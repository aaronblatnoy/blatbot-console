// The runner terminal: a live shell on a bot's own machine, in the bot's own environment, opened
// from the Agent tile on its card. xterm.js is vendored (static/vendor/xterm-5.5.0), never a CDN.
// The page asks the bot for a one-time ticket (an origin-checked POST), then opens the bot's
// WebSocket and presents the ticket as its first message. Keys go to the shell as bytes; the
// shell's output comes back as bytes; nothing typed or shown is kept by this page.

export function initTerminal({ escapeHTML, icon, homeBase, state, onChanged, configureBot }) {
  const T = { slug: '', bot: null, term: null, fit: null, ws: null, el: null, status: 'off', height: 460, observer: null };

  function apiBaseFor(b) {
    // The bot this page is served beside goes through the page's own origin; another bot is
    // reached at its own console API, as every other card value is.
    return b.current ? homeBase : b.api_base;
  }
  function wsUrl(base) {
    const u = new URL(`${base}/terminal/ws`, location.href);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.toString();
  }

  function theme() {
    return {
      background: '#070b18', foreground: '#e6e9f5', cursor: '#ab9dff', cursorAccent: '#070b18',
      selectionBackground: 'rgba(143,124,255,.35)',
      black: '#1b2240', red: '#ff7a7a', green: '#3ddc97', yellow: '#ffc56b', blue: '#7aa8ff',
      magenta: '#b9a6ff', cyan: '#45d6c4', white: '#d5daea',
      brightBlack: '#5b6690', brightRed: '#ff9a9a', brightGreen: '#6ee7b4', brightYellow: '#ffd48f',
      brightBlue: '#9cc0ff', brightMagenta: '#cfc2ff', brightCyan: '#7ee8da', brightWhite: '#f5f7fd',
    };
  }

  function openLink(uri) {
    try {
      const u = new URL(uri);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      window.open(u.toString(), '_blank', 'noopener');
    } catch { /* not a link */ }
  }

  // A URL the terminal shows across several full rows (a sign-in link longer than the window)
  // is one link: rows are joined while the row above is filled to its last column.
  function wrappedLinkProvider(term) {
    const rowText = i => { const l = term.buffer.active.getLine(i); return l ? l.translateToString(false) : ''; };
    return {
      provideLinks(y, callback) {
        const cols = term.cols, links = [];
        const lo = Math.max(0, y - 1 - 12);
        for (let r = lo; r <= y - 1; r++) {
          const text = rowText(r);
          const re = /https?:\/\/[^\s"'<>]+/g;
          let m;
          while ((m = re.exec(text))) {
            let url = m[0], endRow = r, endCol = m.index + m[0].length;
            // Rows join while the link reaches the window's edge, or ends a row that is otherwise
            // blank and the next row carries on from its first column: an app that draws a long link
            // in a box narrower than the window breaks it with line ends of its own (a sign-in link).
            let piece = endCol - m.index;
            while (endRow + 1 < term.buffer.active.length) {
              const full = endCol >= cols;
              const boxed = piece >= 40 && rowText(endRow).slice(endCol).trim() === '';
              if (!full && !boxed) break;
              const next = rowText(endRow + 1);
              const more = (next.match(/^[^\s"'<>]+/) || [''])[0];
              if (!more) break;
              url += more; endRow += 1; endCol = more.length; piece = more.length;
            }
            if (endRow === r) continue;            // single-row links are the addon's
            if (y - 1 < r || y - 1 > endRow) continue;
            links.push({ range: { start: { x: m.index + 1, y: r + 1 }, end: { x: endCol, y: endRow + 1 } },
              text: url, activate: (_e, t) => openLink(t) });
          }
        }
        callback(links.length ? links : undefined);
      },
    };
  }

  function makeTerm() {
    const term = new window.Terminal({
      fontFamily: '"JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      fontSize: 13, lineHeight: 1.15, cursorBlink: true, allowProposedApi: true, scrollback: 5000,
      macOptionIsMeta: false, macOptionClickForcesSelection: true, theme: theme(),
      linkHandler: { activate: (_e, text) => openLink(text), allowNonHttpProtocols: false },
    });
    const fit = new window.FitAddon.FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new window.WebLinksAddon.WebLinksAddon((_e, uri) => openLink(uri)));
    term.registerLinkProvider(wrappedLinkProvider(term));
    // "c to copy" and other copy keys send the text as an OSC 52 clipboard write; put it on this
    // computer's clipboard. A read request ("?") is never answered.
    term.parser.registerOscHandler(52, data => {
      const b64 = data.slice(data.indexOf(';') + 1);
      if (!b64 || b64 === '?') return true;
      try {
        const text = new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
        navigator.clipboard?.writeText(text).catch(() => {});
      } catch { /* not base64 */ }
      return true;
    });
    return { term, fit };
  }

  function panelHTML(b) {
    const runners = (((state.botOptions || {}).agent) || []).map(a => `<button type="button" class="term-runner${a.key === b.agent ? ' is-picked' : ''}" data-term-runner="${escapeHTML(a.key)}" aria-pressed="${a.key === b.agent}">${escapeHTML(a.title)}</button>`).join('');
    return `<div class="term-inner"><div class="term-window" role="region" aria-label="${escapeHTML(b.title)} terminal">
      <header class="term-bar">
        <span class="term-lights" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="term-name">${escapeHTML(b.title)}</span>
        <span class="term-host">${icon('system')}${escapeHTML(b.machine_title || b.machine || '')}</span>
        <span class="term-state" data-term-state aria-hidden="true"></span>
        <span class="term-runners" role="group" aria-label="Runner">${runners}</span>
        <button type="button" class="term-icon" data-term-reconnect aria-label="Reconnect" hidden>${icon('refresh')}</button>
        <button type="button" class="term-icon" data-term-close aria-label="Close">${icon('close')}</button>
      </header>
      <div class="term-screen" data-term-screen></div>
      <div class="term-grip" data-term-grip aria-hidden="true"></div>
    </div></div>`;
  }

  function setStatus(s) {
    T.status = s;
    const mark = T.el?.querySelector('[data-term-state]');
    if (mark) mark.dataset.state = s;
    const again = T.el?.querySelector('[data-term-reconnect]');
    if (again) again.hidden = !(s === 'closed' || s === 'busy' || s === 'failed');
  }

  async function connect() {
    const b = T.bot;
    if (!b) return;
    setStatus('connecting');
    const base = apiBaseFor(b);
    let ticket;
    try {
      const r = await fetch(`${base}/terminal/ticket`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ slug: b.slug }), cache: 'no-store',
      });
      if (!r.ok) throw new Error(String(r.status));
      ticket = (await r.json()).ticket;
    } catch {
      setStatus('failed');
      return;
    }
    const ws = new WebSocket(wsUrl(base));
    ws.binaryType = 'arraybuffer';
    T.ws = ws;
    const enc = new TextEncoder();
    ws.onopen = () => {
      T.fit.fit();
      ws.send(JSON.stringify({ ticket, cols: T.term.cols, rows: T.term.rows }));
    };
    ws.onmessage = ev => {
      if (typeof ev.data === 'string') {
        let msg = {};
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'ready') { setStatus('live'); T.term.focus(); sendSize(); }
        if (msg.type === 'readback' && (msg.changes || []).length) onChanged?.(b.slug, msg.changes);
        return;
      }
      T.term.write(new Uint8Array(ev.data));
    };
    ws.onclose = ev => {
      if (T.ws !== ws) return;
      T.ws = null;
      setStatus(ev.code === 4409 ? 'busy' : ev.code === 4401 ? 'failed' : 'closed');
    };
    T.dataSub?.dispose();
    T.binSub?.dispose();
    T.dataSub = T.term.onData(d => { if (T.ws && T.ws.readyState === 1) T.ws.send(enc.encode(d)); });
    T.binSub = T.term.onBinary(d => {
      if (!T.ws || T.ws.readyState !== 1) return;
      const bytes = new Uint8Array(d.length);
      for (let i = 0; i < d.length; i++) bytes[i] = d.charCodeAt(i) & 0xff;
      T.ws.send(bytes);
    });
  }

  function sendSize() {
    if (T.ws && T.ws.readyState === 1 && T.term) T.ws.send(JSON.stringify({ type: 'resize', cols: T.term.cols, rows: T.term.rows }));
  }

  function refit() {
    if (!T.fit || !T.el) return;
    try { T.fit.fit(); } catch { /* hidden */ }
    sendSize();
  }

  // xterm.js (about 290 KB) is fetched the first time a terminal opens, never on page load.
  let xtermLoad = null;
  function loadXterm() {
    if (window.Terminal && window.FitAddon && window.WebLinksAddon) return Promise.resolve();
    const base = new URL('./vendor/xterm-5.5.0/', import.meta.url);
    const one = name => new Promise((resolve, reject) => {
      const s = Object.assign(document.createElement('script'), { src: new URL(name, base).href, async: false });
      s.onload = resolve; s.onerror = reject; document.head.append(s);
    });
    xtermLoad ||= Promise.all(['xterm.js', 'addon-fit.js', 'addon-web-links.js'].map(one)).catch(e => { xtermLoad = null; throw e; });
    return xtermLoad;
  }
  function open(b) {
    if (T.slug === b.slug) return;
    if (!window.Terminal) { loadXterm().then(() => open(b)).catch(() => {}); return; }
    if (T.slug) close({ quiet: true });
    T.slug = b.slug; T.bot = b;
    const el = document.createElement('section');
    el.className = 'term-panel';
    el.dataset.termPanel = b.slug;
    el.innerHTML = panelHTML(b);
    T.el = el;
    const screen = el.querySelector('[data-term-screen]');
    screen.style.height = `${T.height}px`;
    const { term, fit } = makeTerm();
    T.term = term; T.fit = fit;
    mount();
    term.open(screen);
    requestAnimationFrame(() => { el.classList.add('is-open'); refit(); });
    T.observer = new ResizeObserver(() => refit());
    T.observer.observe(screen);
    wireGrip(el, screen);
    connect();
  }

  function close({ quiet = false } = {}) {
    const el = T.el, slug = T.slug;
    if (!el) return;
    try { T.ws?.close(1000, 'closed'); } catch { /* gone */ }
    T.ws = null;
    T.observer?.disconnect();
    T.slug = ''; T.bot = null;
    const term = T.term;
    T.term = null; T.fit = null; T.el = null;
    el.classList.remove('is-open');
    const done = () => { term?.dispose(); el.remove(); };
    if (quiet) done(); else el.addEventListener('transitionend', done, { once: true });
    window.setTimeout(done, 400);
    // What changed in the agent setup is read back when the terminal closes; follow it.
    if (!quiet) [1500, 6000, 15000].forEach(ms => window.setTimeout(() => onChanged?.(slug, null), ms));
  }

  function wireGrip(el, screen) {
    const grip = el.querySelector('[data-term-grip]');
    grip.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      const y0 = ev.clientY, h0 = screen.getBoundingClientRect().height;
      grip.setPointerCapture(ev.pointerId);
      const move = e => { T.height = Math.max(220, Math.min(window.innerHeight - 120, h0 + e.clientY - y0)); screen.style.height = `${T.height}px`; };
      const up = () => { grip.removeEventListener('pointermove', move); refit(); };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up, { once: true });
    });
  }

  // The bot list is redrawn often; the one terminal element moves into its card's slot each
  // time, so the live shell and its screen survive every redraw.
  function mount() {
    if (!T.el) return;
    const slot = document.querySelector(`[data-term-slot="${CSS.escape(T.slug)}"]`);
    if (!slot) {
      if (!document.querySelector(`[data-bot="${CSS.escape(T.slug)}"]`) && T.el.isConnected) close({ quiet: true });
      return;
    }
    if (T.el.parentElement !== slot) {
      const focused = T.el.contains(document.activeElement);
      slot.appendChild(T.el);
      if (focused) T.term?.focus();
      requestAnimationFrame(refit);
    }
    const b = (state.bots || []).find(x => x.slug === T.slug);
    if (b) {
      T.bot = b;
      T.el.querySelectorAll('[data-term-runner]').forEach(btn => {
        const on = btn.dataset.termRunner === b.agent;
        btn.classList.toggle('is-picked', on); btn.setAttribute('aria-pressed', String(on));
      });
    }
  }

  function slot(b) {
    return b.terminal ? `<div class="term-slot" data-term-slot="${escapeHTML(b.slug)}"></div>` : '';
  }

  document.addEventListener('click', ev => {
    if (!T.el) return;
    if (ev.target.closest('[data-term-close]')) { close(); return; }
    if (ev.target.closest('[data-term-reconnect]')) { T.term?.reset(); connect(); return; }
    const runner = ev.target.closest('[data-term-runner]');
    if (runner && T.bot && runner.dataset.termRunner !== T.bot.agent) configureBot(T.bot.slug, { agent: runner.dataset.termRunner });
  });
  window.addEventListener('beforeunload', () => { try { T.ws?.close(1000, 'page closed'); } catch { /* gone */ } });

  return {
    slot, mount, open, close,
    toggle(b) { if (T.slug === b.slug) close(); else open(b); },
    isOpen: slug => T.slug === slug,
  };
}
