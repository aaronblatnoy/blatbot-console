// The chat side of the console: the sidebar's Workstreams and Sessions, Everything (every message
// in and out, newest at the bottom), one workstream's thread (every session, message, ask and answer
// of one line of work, across whichever chat it came through), and a session's ledger as a thread.
// An old channel address (/console/c/<name>) still opens that chat's thread; nothing links to it.
// Every message, name and count comes from the API (inbox, outbox, tasks, groups); nothing here
// decides what a message means. The composer sends what is typed as the owner's own message to the chosen
// bot (POST /owner/message), through the same inbox as the owner's Telegram messages; where it was typed is its
// context (a workstream's view starts the work there, a session's view continues that session). Its
// reply is read back into the thread like every other message. A new session starts a code change
// (POST /code/change), whose merge comes back as an ordinary ask.

import { showText, showTitle, foldLead, splitRunOn, sessionName, splitRouting, splitQuote, stripMedia, wholeSentences, dropClippedTail, splitInlineBullets } from './clean.js?v=pass1';

// No blobs at rest: a message past about four lines or 280 characters shows its lead and structure;
// the rest opens from one control (clean.js foldLead).
const PREVIEW_CHARS = 240; // the API's short preview; a message longer than this has its whole text fetched

export function initDuet(deps) {
  const { botTitle = 'Blatbot', apiBase = () => '/console/api', api, post, escapeHTML, icon, avatar, channelMark, formatTime, showNotice, state, navigate, surfaceWord } = deps;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const D = { inbox: null, outbox: null, tasks: null, groups: null, requests: null, loadedAt: 0, dirty: true,
    full: { in: new Map(), out: new Map() }, sort: 'recent', query: '', sent: [], pollTimer: 0, sessionTask: null, sessionId: '', timer: 0, shown: 60, workstreams: null, wsThread: null, wsName: '', wsAllSessions: false };
  const CHAT_VIEWS = new Set(['everything', 'channel', 'workstream', 'session']);
  const esc = escapeHTML;

  // ---- data ----------------------------------------------------------------------------------
  // The gateway answers one request at a time, so the order asked is the order answered: what the first
  // view draws is asked first (the sidebar's two small lists), the heavy message lists after, and only as many
  // rows as a thread draws (LIST_ROWS); older rows are asked for when the thread is scrolled back to them.
  const LIST_ROWS = 200;
  async function load(force = false) {
    if (!force && !D.dirty && D.inbox) return;
    const side = loadSide().then(() => renderSide()).catch(() => {});
    const rows = Math.min(1000, Math.max(LIST_ROWS, D.shown * 2));
    const [inbox, outbox, groups, requests] = await Promise.all([
      api(`/inbox?limit=${rows}`), api(`/outbox?limit=${rows}`), api('/groups').catch(() => null),
      api('/requests?state=running').catch(() => []),
    ]);
    await loadWhole(inbox, outbox);
    await side;
    Object.assign(D, { inbox, outbox, groups: groups?.groups || [], requests: requests || [], dirty: false, loadedAt: Date.now() });
    state.inbox = inbox; state.outbox = outbox;
  }

  // The lists carry a ~240 character preview; the whole text of the longer messages comes from one read
  // endpoint, once per message. A message the server withholds stays on its preview.
  async function loadWhole(inbox, outbox) {
    const need = { in: [], out: [] };
    // Only the newest rows a thread draws need their whole text now.
    const newest = (list, at) => list.sort((a, b) => (Number(at(b)) || 0) - (Number(at(a)) || 0)).slice(0, D.shown + 40);
    for (const e of newest((inbox?.lanes || []).flatMap(l => l.events || []), e => e.created_at)) if (e.kind === 'message' && e.chars > PREVIEW_CHARS && !D.full.in.has(e.id)) need.in.push(e.id);
    for (const r of newest([...(outbox?.rows || [])], r => r.sent_at || r.created_at)) if (r.chars > PREVIEW_CHARS && !D.full.out.has(r.id)) need.out.push(r.id);
    const jobs = [];
    for (let i = 0; i < Math.max(need.in.length, need.out.length); i += 200) {
      const a = need.in.slice(i, i + 200), b = need.out.slice(i, i + 200);
      jobs.push(api(`/messages/text?in=${a.join(',')}&out=${b.join(',')}`).then(res => {
        for (const [id, t] of Object.entries(res?.in || {})) D.full.in.set(Number(id), t);
        for (const [id, t] of Object.entries(res?.out || {})) D.full.out.set(Number(id), t);
      }).catch(() => { /* the previews stand in; the next load tries again */ }));
    }
    await Promise.all(jobs);
  }
  // The text to draw for one list row: the whole message when held, else the preview cut back to its
  // last whole sentence.
  function bodyOf(kind, row, preview) {
    const whole = D.full[kind].get(row.id);
    if (whole && whole !== '[withheld]') return dropClippedTail(whole);
    return dropClippedTail(wholeSentences(preview, row.chars > PREVIEW_CHARS));
  }

  function keyOf(name) { return showTitle(name) || 'Someone'; }
  // A chat the API could not name (a bare id) is not shown as a channel or a label: names only.
  const ID_LIKE = /^(?:\+?[\d\s().-]{7,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|(?:tg|imessage|whatsapp|sms|email):\S+|Someone)$/i;
  const named = name => !ID_LIKE.test(String(name || ''));

  // The chats hold only conversations started in the console (owner, 2026-12-20): a message that came
  // in or went out on any other surface (Telegram, email, a Claude Code session) is not drawn here.
  const FROM_CONSOLE = 'console';
  const inConsole = row => String(row?.surface || '').toLowerCase() === FROM_CONSOLE;

  // One list of messages, each tagged with the channel (the name the API gives its chat).
  function messages() {
    const out = [];
    for (const lane of D.inbox?.lanes || []) {
      const chan = keyOf(lane.label);
      for (const e of lane.events || []) {
        if (e.kind !== 'message' || !inConsole(e)) continue;
        const u = unwrap(bodyOf('in', e, e.preview));
        const { text, photos, refs } = u;
        if (!showText(text) && !photos) continue;
        // Who said it comes from the API (the sender a group message's routing note names); a message from
        // anyone but the owner sits on the bot's side with their name, never as the owner's own bubble.
        const own = e.own !== false;
        const from = own ? '' : (e.from || u.from || '');
        const quote = e.quote || u.quote;
        out.push({ id: `in-${e.id}`, dir: 'in', own, chan, at: Number(e.created_at) || 0, from, quote, photos, refs, held: !!e.held,
          text, surface: e.surface || '', kind: e.kind_label || '', status: e.status, error: e.error || '' });
      }
    }
    for (const r of D.outbox?.rows || []) {
      if (!inConsole(r)) continue;
      if (r.shown_as === 'ask' || r.shown_as === 'quiet') {
        const body = bodyOf('out', r, r.preview || '');
        out.push({ id: `out-${r.id}`, dir: 'run', chan: keyOf(r.to), at: Number(r.sent_at || r.created_at) || 0,
          state: r.shown_as === 'ask' ? 'pending' : 'neutral', title: lineTitle(body), text: body.replace(/[\uE000-\uF8FF]/g, '').trim(), ask: r.shown_as === 'ask' });
        continue;
      }
      // A run's failure told in the tool's raw words is one plain line; the raw words open from it.
      if (r.failed_line) {
        const raw = bodyOf('out', r, r.preview || '').replace(/\s*\(tmux [^)]*\)/gi, '');
        out.push({ id: `out-${r.id}`, dir: 'run', chan: keyOf(r.to), at: Number(r.sent_at || r.created_at) || 0,
          state: 'failed', title: r.failed_line, text: showText(raw).trim(), ask: false });
        continue;
      }
      out.push({ id: `out-${r.id}`, dir: 'out', chan: keyOf(r.to), at: Number(r.sent_at || r.created_at) || 0,
        text: bodyOf('out', r, r.preview || ''), surface: r.surface || '', kind: r.kind === 'reply' ? '' : (r.kind_label || ''), status: r.status, error: r.error || '' });
    }
    return out.sort((a, b) => a.at - b.at);
  }

  // A group message arrives wrapped in the gateway's routing header ("[telegram group: ... | from: X | ...]",
  // "[inkbox:group_whatsapp conversation_id=... from=...]"). Only the sender's name and the words are shown.
  // A mention of the bot itself ("@sample_bot") is how the message reached it, not part of what was said.
  const BOT_MENTION = /(^|\s)@\w*bot\b[,:]?/gi;
  function unwrap(raw) {
    const { header, body: said } = splitRouting(raw);
    const body = said.replace(BOT_MENTION, '$1').replace(/^[ \t]+/gm, '');
    const q = splitQuote(body);
    const media = stripMedia(q.body);
    const quote = stripMedia(q.quote).text;
    if (!header) return { from: '', text: media.text, quote, photos: media.photos, refs: media.refs };
    const who = (header.match(/from:\s*([^|\]]+?)\s*(?:\||$)/i) || header.match(/from=(\S+)/i) || [])[1] || '';
    return { from: named(who) ? who.trim() : '', text: media.text, quote, photos: media.photos, refs: media.refs };
  }
  // The one line an ask or a quiet note is drawn as: its first line with words, never markup.
  function lineTitle(text) {
    const lines = String(text || '').split('\n').map(l => l.replace(/<[^>]+>/g, '').replace(/[\uE000-\uF8FF`*_]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const first = lines[0] || '';
    // A draft's first line is often only who it goes to; its subject follows.
    return lines[1] && first.length < 48 && !/[.!?]$/.test(first) ? `${first} · ${lines[1]}` : first;
  }
  function groupFor(name) { return (D.groups || []).find(g => keyOf(g.title) === name) || null; }

  function channels() {
    const map = new Map();
    for (const m of messages()) {
      const c = map.get(m.chan) || { name: m.chan, last: 0, surfaces: new Map(), open: 0 };
      c.last = Math.max(c.last, m.at);
      if (m.surface) c.surfaces.set(m.surface, (c.surfaces.get(m.surface) || 0) + 1);
      map.set(m.chan, c);
    }
    for (const lane of D.inbox?.lanes || []) {
      const c = map.get(keyOf(lane.label));
      if (c) c.open += (lane.counts?.pending || 0) + (lane.counts?.running || 0);
    }
    const list = [...map.values()].filter(c => named(c.name)).map(c => ({ ...c, surface: [...c.surfaces.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '', group: groupFor(c.name) }));
    list.sort(D.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => b.last - a.last);
    return list;
  }

  // ---- marks -----------------------------------------------------------------------------------
  function chanMark(c) {
    if (c.group) return `<span class="side-mark">${icon('groups')}</span>`;
    return `<span class="side-mark">${icon('user')}</span>`;
  }

  // ---- conversations: made by hand (owner, 2026-12-20) -------------------------------------------------
  // + under Conversations opens a name field in place at the top of the list; Enter makes it and opens it,
  // Escape or a click away closes it. Nothing is made for him: the list holds only what he named here.
  // Folding the panel (and only that) slides the page beside it.
  let slideTimer = 0;
  function slideSide() { document.body.classList.add('side-moving'); clearTimeout(slideTimer); slideTimer = setTimeout(() => document.body.classList.remove('side-moving'), 320); }
  function openNewConversation(btn) {
    const host = $('#side-workstreams');
    const open = host.querySelector('.side-new');
    if (open) { open.querySelector('input').focus(); return; }
    const form = document.createElement('form');
    form.className = 'side-new';
    form.innerHTML = '<input type="text" maxlength="32" aria-label="Conversation name" autocomplete="off" spellcheck="false">';
    host.prepend(form);
    btn.setAttribute('aria-expanded', 'true');
    const input = form.querySelector('input');
    const close = () => { form.remove(); btn.setAttribute('aria-expanded', 'false'); };
    input.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    input.addEventListener('blur', () => setTimeout(() => { if (!form.dataset.busy && !input.value.trim()) close(); }, 120));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const name = input.value.replace(/\s+/g, ' ').trim();
      if (!name || form.dataset.busy) return;
      form.dataset.busy = '1'; input.disabled = true;
      try {
        const res = await post('/workstreams/create', { name });
        if (res?.error) throw new Error(res.error);
        close();
        await loadSide(); renderSide();
        navigate(`/console/w/${encodeURIComponent(res.name)}`);
      } catch (error) {
        delete form.dataset.busy; input.disabled = false; input.focus();
        showNotice(error.message, 'error', 8000);
      }
    });
    input.focus();
  }

  // ---- sidebar ----------------------------------------------------------------------------------
  function renderSide() {
    fitSoon();
    const wsHost = $('#side-workstreams');
    const firstPos = new Map();
    if (wsHost) wsHost.querySelectorAll('a[data-ws-key]').forEach(a => firstPos.set(a.dataset.wsKey, a.getBoundingClientRect().top));
    if (wsHost && D.workstreams) {
      const ordered = D.workstreams.slice().sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
      const cap = wsCap();
      let wsShown = D.allWs ? ordered : ordered.slice(0, cap);
      if (!D.allWs && state.activeView === 'workstream' && !wsShown.some(w => w.name === state.workstreamKey)) { const cur = ordered.find(w => w.name === state.workstreamKey); if (cur) wsShown = [...wsShown.slice(0, Math.max(0, cap - 1)), cur]; }
      const wsMore = $('[data-workstreams-more]');
      if (wsMore) { wsMore.textContent = D.allWs ? 'Show fewer' : 'Show all'; wsMore.setAttribute('aria-expanded', String(!!D.allWs)); wsMore.hidden = !D.allWs && ordered.length <= cap; }
      wsHost.innerHTML = wsShown.map(w => `<a href="/console/w/${encodeURIComponent(w.name)}" data-route="workstream" data-ws-key="${esc(w.name)}"${state.activeView === 'workstream' && state.workstreamKey === w.name ? ' aria-current="page"' : ''} title="${esc(w.name)}">
        <span class="side-mark" aria-hidden="true"></span><span class="nav-text">${esc(w.name)}</span></a>`).join('')
        || `<span class="side-empty">${icon('layers')}</span>`;
      if (firstPos.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        wsHost.querySelectorAll('a[data-ws-key]').forEach(a => {
          const was = firstPos.get(a.dataset.wsKey);
          if (was === undefined) return;
          const dy = was - a.getBoundingClientRect().top;
          if (!dy) return;
          a.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
        });
      }
    }
    const sess = $('#side-sessions');
    if (sess) {
      const tasks = D.tasks || [];
      const live = tasks.filter(t => (['running', 'open'].includes(t.state) || /^waiting_[a-z]+$/.test(t.state)) || (t.runs || []).some(r => r.state === 'running' || r.state === 'pending'));
      const byNew = (list) => list.slice().sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
      const shown = D.allSessions ? byNew(tasks) : byNew(live.length ? live : tasks).slice(0, 8);
      if (!D.allSessions && state.activeView === 'session' && state.sessionId !== 'new' && !shown.some(t => String(t.id) === String(state.sessionId))) { const cur = tasks.find(t => String(t.id) === String(state.sessionId)); if (cur) shown.push(cur); }
      const more = $('[data-sessions-more]');
      if (more) { more.textContent = D.allSessions ? 'Show fewer' : 'Show all'; more.setAttribute('aria-expanded', String(!!D.allSessions)); more.hidden = !D.allSessions && tasks.length <= shown.length; }
      sess.innerHTML = shown.map(t => {
        const st = taskState(t);
        return `<a href="/console/s/${encodeURIComponent(t.id)}" data-route="session" data-session-id="${esc(t.id)}"${state.activeView === 'session' && String(state.sessionId) === String(t.id) ? ' aria-current="page"' : ''} title="${esc(sideName(t))}">
          <span class="side-mark"><span class="sess-dot dot-${st}"></span></span><span class="nav-text">${esc(sideName(t))}</span></a>`;
      }).join('') || (D.tasks ? `<span class="side-empty">${icon('terminal')}</span>` : '');
    }
  }

  // A one-line name or line that does not fit ends on a whole word, never on dots or half a word; the whole
  // text stays in its title. Runs after each draw and on resize.
  let fitWatch = null;
  function watchPage() { fitWatch.observe(document.body, { childList: true, subtree: true }); }
  const FIT_SEL = '.acard.kind-proof .acard-head, .side-panel .nav-text, .ln-who > *, .ln-what > *, .msg-first, .ws-sess-name, .chan-bar h1:not([contenteditable="true"]), .msg-quote, .run-title, .prep-row .prep-name, .goal-row .goal-step, .prep-not-row .prep-why, .ledger-title, .goal-line-text, .goal-live-text, .goal-title, .goal-made span, .row-title, .prep-cell, .prep-main b, .prep-main span, .prep-held, .prep-side-head h2, .prep-dry-head b, .dr-cell, .dr-side-head h2, .dr-kv span, .mg-hit b, .mg-side-head h2, .mg-other, .row-who, .person-name, .group-member-name, .stat-note, .conn-name, .bot-contact-value, .dialog-titles h2, .lane-head .who-line strong, .group-row-head .group-row-title, .learn-note';
  let fontsIn = false;
  document.fonts?.ready.then(() => { fontsIn = true; fitWords(); });
  function fitWords(root = document) {
    if (fitWatch) fitWatch.disconnect();
    try { fitAll(root); } finally { if (fitWatch) { fitWatch.takeRecords(); watchPage(); } }
  }
  function fitAll(root) {
    for (const el of root.querySelectorAll(FIT_SEL)) {
      if (el.children.length || !el.offsetParent) continue;
      // Already fitted to this much room: nothing to measure again (a list redraws its ends, not its rows).
      const room = `${el.parentElement.clientWidth}${fontsIn ? '' : ' early'}`;
      if (el._room === room && el.textContent === el.dataset.shown) continue;
      el._room = room;
      if (el.dataset.full === undefined || el.textContent !== el.dataset.shown) el.dataset.full = el.textContent;
      const text = el.dataset.full;
      el.textContent = text;
      if (el.scrollWidth <= el.clientWidth + 1) { el.dataset.shown = text; el.classList.remove('is-cut'); continue; }
      const words = text.split(/\s+/);
      let lo = 1, hi = words.length - 1;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); el.textContent = words.slice(0, mid).join(' '); if (el.scrollWidth <= el.clientWidth + 1) lo = mid; else hi = mid - 1; }
      // A cut never ends on a small joining word ("Fellowship of the" ends "Fellowship"), however many there are.
      let cut = words.slice(0, lo).join(' ');
      // Nor inside a bracket it never closes: "Planner (the demo board" ends "Planner".
      for (let prev = ''; prev !== cut;) {
        prev = cut;
        if (cut.split('(').length > cut.split(')').length && cut.lastIndexOf('(') > 0) cut = cut.slice(0, cut.lastIndexOf('('));
        cut = cut.replace(/[\s,;:–—-]+$/, '').replace(/\s+(?:and|or|but|the|a|an|to|with|of|for|in|on|is|it)$/i, '');
      }
      // A row's muted preview with no room for its first words is left out, never clipped inside a word.
      if (el.tagName === 'I') { el.textContent = cut; if (el.clientWidth < 48 || el.scrollWidth > el.clientWidth + 1) cut = ''; }
      el.textContent = cut; el.dataset.shown = cut; el.classList.add('is-cut');
      if (!el.title) el.title = text;
    }
  }
  let fitTimer = 0;
  function fitSoon() { cancelAnimationFrame(fitTimer); fitTimer = requestAnimationFrame(() => fitWords()); }
  new ResizeObserver(fitSoon).observe(document.body);
  // Rows drawn by the other pages (Suggested, Goals, Approvals) are fitted too: any change to the page asks for a fit,
  // and the fit's own writes are not counted as a change.
  fitWatch = new MutationObserver(() => fitSoon());
  watchPage();

  // Workstreams and Sessions share the middle of the sidebar: Workstreams shows only as many rows as leave
  // Sessions three, the most recently active first, and the rest sit behind its own Show all.
  const SIDE_ROW = 38;
  function wsCap() {
    const box = $('.side-scroll');
    if (!box || !box.clientHeight) return 8;
    const heads = [...box.querySelectorAll('.side-head')].reduce((n, h) => n + h.offsetHeight, 0);
    return Math.max(3, Math.floor((box.clientHeight - heads - 3 * SIDE_ROW - 28) / SIDE_ROW));
  }
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (D.workstreams) renderSide(); }, 120); });
  const WS_WORD = { waiting: 'Waiting on you', running: 'Running', quiet: 'Quiet' };
  function wsMark(st) {
    const cls = st === 'waiting' ? 'pending' : st === 'running' ? 'running' : 'neutral';
    return `<span class="sess-dot ws-dot dot-${cls}" role="img" aria-label="${esc(WS_WORD[st] || 'Quiet')}"></span>`;
  }
  const SKELETON = '<div class="thread-skel" aria-hidden="true"><i></i><i class="r"></i><i></i><i class="r w"></i></div>';

  function taskState(t) {
    const runs = t.runs || [];
    if (/^waiting_[a-z]+$/.test(t.state) || runs.some(r => r.state === 'pending')) return 'pending';
    if (t.state === 'running' || runs.some(r => r.state === 'running')) return 'running';
    if (t.state === 'failed') return 'failed';
    if (t.state === 'done' || t.state === 'closed') return 'done';
    return 'neutral';
  }
  // A title is the shared cleaner's, then masked here as a second line of defence: a typed password, token or
  // key never shows, whatever the API sends.
  const SECRET_RE = /\b(pass(?:word|wd|code)?|pwd|pw|passphrase|secret|token|api[ _-]?key)\b(\s*(?:is|are|=|:|-)\s*|\s+)["'`]?([^\s"'`,;]{3,})/gi;
  function maskSecrets(text) {
    return String(text ?? '')
      .replace(SECRET_RE, (m, word, sep, value) => (/(?:is|are|=|:|-)/.test(sep) || /[0-9!@#$%^&*_+=-]/.test(value)) ? `${word} ••••` : m)
      .replace(/\b(?:sk|pk|ghp|gho|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}\b/g, '••••')
      .replace(/\b[A-Za-z0-9_+/=-]{32,}\b/g, m => (/^[\w.-]+\/[\w.-]+$/.test(m) && !/\d{6}/.test(m)) || !/\d/.test(m) ? m : '••••');
  }
  // A session's name is its task, not the whole sentence that started it: it ends before a "which ...",
  // "because ..." or "so that ..." clause.
  function cleanTitle(text) {
    const name = maskSecrets(sessionName(text));
    const m = name.match(/^(.{6,}?)\s+(?:which|because|so that|since|in order to)\b/i);
    return m && m[1].split(/\s+/).length >= 2 ? m[1].replace(/[,;:\s]+$/, '') : name;
  }
  function sideName(t) { const n = cleanTitle(t.title); return n && !/^untitled/i.test(n) ? n : (cleanTitle(t.summary || '') || 'Session'); }
  // Whole words only: a name that must be short is cut back to its last whole word.
  function wordCut(text, max) {
    const t = String(text || '').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max + 1).replace(/\s+\S*$/, '');
    return cut || t.slice(0, max);
  }

  // ---- text ------------------------------------------------------------------------------------
  // Messages are the API's text. Only presentation is added: code in fences becomes a code block
  // with copy and expand, `code` inline, **bold**, links, and a run of "1. 2. 3." items a list.
  // Telegram-formatted text keeps its few tags: bold, italic, code, quote. Everything else stays text.
  const TAGS = { b: 'strong', strong: 'strong', i: 'em', em: 'em', u: 'u', code: 'code', blockquote: 'blockquote' };
  function inline(text) {
    let html = esc(text);
    html = html.replace(/&lt;(\/?)(b|strong|i|em|u|code|blockquote)&gt;/gi, (m, close, tag) => `<${close}${TAGS[tag.toLowerCase()]}>`);
    html = html.replace(/&lt;a href=(?:&quot;|&#39;)(https?:[^&]+?)(?:&quot;|&#39;)&gt;([\s\S]*?)&lt;\/a&gt;/gi, (m, url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, pre, url) => `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
    return html;
  }
  function codeBlock(lang, code) {
    return `<div class="code-block"><div class="code-head"><span class="code-lang">${esc(lang || 'Plain text')}</span>
      <button class="code-btn" type="button" data-code-expand aria-label="Expand">${icon('expand')}</button>
      <button class="code-btn" type="button" data-code-copy aria-label="Copy">${icon('copy')}</button></div>
      <pre><code>${esc(code.replace(/^\n+|\n+$/g, ''))}</code></pre></div>`;
  }
  function paragraphs(text) {
    const lines = String(text || '').split(/\n/);
    const out = [];
    let list = null;
    let run = []; // consecutive plain lines: one paragraph, a single newline is a line break
    const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
    const flushRun = () => { if (run.length) { out.push(`<p>${run.map(inline).join('<br>')}</p>`); run = []; } };
    const flush = () => { flushRun(); flushList(); };
    for (const raw of lines) {
      const line = raw.trim();
      const num = line.match(/^\d+[.)]\s+(.*)$/);
      const bul = line.match(/^[-*•]\s+(.*)$/);
      if (num || bul) {
        const tag = num ? 'ol' : 'ul';
        flushRun();
        if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
        list.items.push((num || bul)[1]);
        continue;
      }
      flushList();
      if (!line) { flushRun(); continue; }
      // A flattened preview: "lead: 1. a 2. b 3. c" becomes a lead line and a list.
      const parts = line.split(/\s(?=\d{1,2}\.\s)/);
      if (parts.length >= 3 && parts.slice(1).every(p => /^\d{1,2}\.\s/.test(p))) {
        flushRun();
        out.push(`<p>${inline(parts[0])}</p><ol>${parts.slice(1).map(p => `<li>${inline(p.replace(/^\d{1,2}\.\s/, ''))}</li>`).join('')}</ol>`);
        continue;
      }
      const ro = splitRunOn(line);
      if (ro) {
        flushRun();
        if (ro.lead) out.push(`<p>${inline(ro.lead)}</p>`);
        out.push(`<ul>${ro.items.map(i => `<li>${inline(i)}</li>`).join('')}</ul>`);
        continue;
      }
      const bl = splitInlineBullets(line);
      if (bl) {
        flushRun();
        if (bl.lead) out.push(`<p>${inline(bl.lead)}</p>`);
        out.push(`<ul>${bl.items.map(i => `<li>${inline(i)}</li>`).join('')}</ul>`);
        continue;
      }
      run.push(line);
    }
    flush();
    return out.join('');
  }
  // Long messages show up to a sentence or paragraph end; the rest sits behind an expand control.
  const WITHHELD = /^\s*\[withheld\]\s*$/i;
  function withheldMark() { return `<span class="msg-withheld" role="img" aria-label="Withheld">${icon('permissions')}</span>`; }
  function looksLikeData(text) { const t = String(text || '').trim(); return /^[[{]/.test(t) && /"[\w ]+"\s*:/.test(t) && t.length > 40; }
  function renderFolded(text) {
    if (WITHHELD.test(text)) return withheldMark();
    // A raw data answer (an API's JSON) is a closed JSON mark; its contents open from it.
    if (looksLikeData(text)) return `<details class="data-fold"><summary>${icon('code')}<span>JSON</span></summary><pre><code>${esc(String(text).trim().replace(/\s*(?:…|\.\.\.)\s*$/, ''))}</code></pre></details>`;
    // A run-on list becomes its lead and items first, so the fold counts the lines it really draws.
    let fenced = false;   // code and JSON inside a fence are never reshaped as prose
    const shaped = showText(text).split('\n').map(line => {
      if (/^\s*```/.test(line)) fenced = !fenced;
      if (fenced) return line;
      const ro = splitRunOn(line);
      return ro ? [ro.lead, ...ro.items.map(i => `- ${i}`)].filter(Boolean).join('\n') : line;
    }).join('\n');
    let { head, rest } = foldLead(shaped);
    if (rest && ((head.match(/```/g) || []).length % 2) === 1) {
      // The fold fell inside a fence: it carries on to the fence's end, so a block is never split in two.
      const close = rest.indexOf('```');
      if (close >= 0) { head += rest.slice(0, close + 3); rest = rest.slice(close + 3).replace(/^\n+/, ''); } else { head += rest; rest = ''; }
    }
    if (!rest) return renderText(head);
    return `${renderText(head)}<div class="fold-rest" hidden>${renderText(rest)}</div><button class="code-btn fold-btn" type="button" data-fold-toggle aria-expanded="false" aria-label="Expand">${icon('expand')}</button>`;
  }
  // Machine output (an API's JSON) inside a message, fenced or not, is the same closed JSON mark as a JSON answer.
  function dataMark(code) {
    return `<details class="data-fold"><summary>${icon('code')}<span>JSON</span></summary><pre><code>${esc(String(code).trim().replace(/\s*(?:…|\.\.\.)\s*$/, ''))}</code></pre></details>`;
  }
  const DATA_LANGS = new Set(['', 'json', 'jsonc', 'json5', 'jsonl', 'ndjson', 'text', 'txt', 'log', 'output', 'response']);
  function isJsonText(code) {
    const t = String(code || '').trim();
    if (!/^[[{]/.test(t)) return false;
    try { JSON.parse(t); return true; } catch { return /"[\w .@:-]+"\s*:/.test(t) && t.length > 40; }
  }
  // The end of the JSON value that starts at src[start] (a { or [), or -1 when it is not closed.
  function jsonEnd(src, start) {
    let depth = 0, inStr = false;
    for (let i = start; i < src.length; i += 1) {
      const c = src[i];
      if (inStr) { if (c === '\\') i += 1; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{' || c === '[') depth += 1;
      else if (c === '}' || c === ']') { depth -= 1; if (depth === 0) return i + 1; }
    }
    return -1;
  }
  // Unfenced prose with a JSON block in it: the text around it stays text, the block becomes the mark.
  function proseWithData(src) {
    const out = [];
    let pos = 0;
    const re = /(^|\n)[ \t]*(?=[[{])/g;
    let m;
    while ((m = re.exec(src))) {
      const at = m.index + m[0].length;
      const end = jsonEnd(src, at);
      const block = end > 0 ? src.slice(at, end) : src.slice(at);
      if (!isJsonText(block) || block.length < 40) continue;
      out.push(paragraphs(src.slice(pos, at)), dataMark(block));
      pos = end > 0 ? end : src.length;
      re.lastIndex = pos;
    }
    if (!out.length) return paragraphs(src);
    out.push(paragraphs(src.slice(pos)));
    return out.join('');
  }
  function renderText(text) {
    let src = String(text || '');
    if ((src.match(/```/g) || []).length % 2 === 1) src += '\n```';   // a fence cut off before it closed
    const parts = src.split(/```/);
    if (parts.length < 3) return proseWithData(src);
    return parts.map((part, i) => {
      if (i % 2 === 0) return proseWithData(part);
      const m = part.match(/^([A-Za-z0-9_+-]{1,16})?\s*\n?([\s\S]*)$/);
      const lang = String(m?.[1] || '').toLowerCase();
      const code = m?.[2] ?? part;
      // Real code the bot was asked to write stays a code block; JSON and other machine output is the mark.
      if (DATA_LANGS.has(lang) && isJsonText(code)) return dataMark(code);
      return codeBlock(m?.[1] || '', code);
    }).join('');
  }

  // ---- photos --------------------------------------------------------------------------------------
  // A photo someone sent is a small rounded thumbnail that opens larger in place when the gateway serves the
  // stored file; a neutral photo mark when it is not kept; a lock when the chat may concern patient data.
  // The message carries only a short handle (ph-...), never a file name or type.
  const photoCache = new Map();
  function photosHTML(m) {
    const refs = m.refs || [];
    const blind = Math.max(0, (m.photos || 0) - refs.length);
    const thumbs = refs.map(ref => `<button class="photo-thumb" type="button" data-photo="${esc(ref)}" aria-label="Photo" aria-expanded="false"><span class="photo-mark">${icon('image')}</span></button>`).join('');
    const marks = blind ? `<span class="msg-photo" role="img" aria-label="Photo">${icon('image')}</span>`.repeat(Math.min(blind, 3)) : '';
    return `<span class="photo-row">${thumbs}${marks}</span>`;
  }
  function photoState(ref) {
    if (!photoCache.has(ref)) {
      photoCache.set(ref, fetch(`${apiBase()}/media?ref=${encodeURIComponent(ref)}`).then(async res => {
        if (res.status === 403) return { state: 'phi' };
        if (!res.ok) return { state: 'none' };
        return { state: 'ok', url: URL.createObjectURL(await res.blob()) };
      }).catch(() => ({ state: 'none' })));
    }
    return photoCache.get(ref);
  }
  function hydratePhotos(root = document) {
    $$('.photo-thumb:not([data-ready])', root).forEach(btn => {
      btn.dataset.ready = '1';
      photoState(btn.dataset.photo).then(res => {
        if (!btn.isConnected) return;
        if (res.state === 'ok') { btn.innerHTML = `<img src="${res.url}" alt="" decoding="async">`; btn.classList.add('has-img'); }
        else if (res.state === 'phi') { btn.classList.add('is-locked'); btn.innerHTML = `<span class="photo-mark">${icon('permissions')}</span>`; btn.disabled = true; }
        else { btn.classList.add('is-plain'); btn.disabled = true; }
      });
    });
  }

  // ---- thread ------------------------------------------------------------------------------------
  // A status line is a mark plus one plain sentence: tool names, code, error dumps and receipts never show.
  function plainSentence(text, max = 140) {
    let t = maskSecrets(String(text ?? ''));
    t = t.replace(/```[\s\S]*?```/g, ' ').replace(/^#{1,6}\s.*$/gm, ' ').replace(/\bERROR\b:?.*$/gim, ' ');
    t = t.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b:?/g, ' ').replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^(?:none|nothing)\.\s*/i, '');
    const m = t.match(/^[^.!?]*[.!?]/);
    const s1 = (m ? m[0] : t).trim();
    return s1.length > max || !/[.!?]$/.test(s1) && s1.length > 90 ? '' : s1;
  }
  // The bot's own receipt of a run is never part of its answer.
  function stripReceipt(text) {
    return String(text ?? '').split('\n').filter(line => !(
      /^\s*Done via\b.*\bin\s+[\d.]+\s*s\b/i.test(line) || /WRITES PERFORMED:/i.test(line) ||
      /^\s*Nothing was sent, created, changed or deleted\.?\s*$/i.test(line) ||
      /^\s*[-•*]?\s*[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*:/i.test(line))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // Consecutive status lines of the bot's own (a limit, a failure to finish) stand as one.
  const BOT_STATUS_RE = /(usage limit|hit a limit|can'?t run that right now|couldn'?t finish|something broke on my side|same limit)/i;
  function collapseStatus(list) {
    const out = [];
    for (const m of list) {
      const prev = out[out.length - 1];
      if (prev && m.dir === 'out' && prev.dir === 'out' && !m.pending && !prev.pending && String(m.text).length < 260 && BOT_STATUS_RE.test(m.text) && BOT_STATUS_RE.test(prev.text)) { out[out.length - 1] = { ...m, stacked: true }; continue; }
      out.push(m);
    }
    return out;
  }
  const STAMP_TONE = { Failed: 'failed', Approved: 'done', Declined: 'neutral', Cancelled: 'neutral', Expired: 'neutral', Waiting: 'pending' };
  const STATUS_STAMP = { failed: ['Failed', 'failed'], held: ['Held', 'pending'], queued: ['Queued', 'running'], sending: ['Sending', 'running'], quiet: ['Quiet', 'neutral'], pending: ['Waiting', 'pending'], running: ['Running', 'running'] };
  function stamp(status) {
    const s = STATUS_STAMP[status];
    return s ? `<span class="msg-stamp stamp-${s[1]}">${s[0]}</span>` : '';
  }
  function dayWord(at) {
    const d = new Date(at * 1000);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function msgHTML(m, { showChan = false } = {}) {
    const when = m.at ? `${formatTime(m.at)}${m.surface ? ` · ${surfaceWord(m.surface)}` : ''}` : '';
    const chan = showChan && m.chan && named(m.chan) ? `<span class="msg-chan">${icon('chat')}${esc(m.chan)}</span>` : '';
    const dry = '';
    const trouble = m.error || m.status === 'failed' || m.status === 'held' ? `<span class="msg-trouble" title="${esc(m.error || STATUS_STAMP[m.status]?.[0] || '')}"></span>` : '';
    if (m.dir === 'sys') {
      const kind = m.kind ? `<span class="msg-stamp stamp-${STAMP_TONE[m.kind] || 'neutral'}">${esc(m.kind)}</span>` : '';
      const said = plainSentence(m.text) || (m.kind === 'Failed' ? 'It did not finish.' : '');   // a failed line always has its sentence
      if (m.status === 'pending' && !said) return '';   // a waiting line says what it waits on, or it is not drawn
      return `<div class="msg msg-sys${m.status === 'pending' ? ' is-waiting' : ''}" title="${esc(when)}">${chan}${kind}${said ? `<span class="msg-sys-text">${esc(said)}</span>` : ''}${stamp(m.status)}</div>`;
    }
    if (m.dir === 'run') {
      const words = { done: 'Done', failed: 'Failed', pending: 'Waiting', running: 'Running', neutral: 'Run' }[m.state] || 'Run';
      const body = m.text ? `<div class="run-body"><div class="run-body-in">${esc(m.text)}</div></div>` : '';
      return `<div class="msg msg-run${m.ask ? ' is-ask' : ''}${m.text ? '' : ' is-flat'}" title="${esc(when)}"><button class="run-sum" type="button" data-run-open aria-expanded="false"${m.text ? '' : ' tabindex="-1"'}><span class="sess-dot dot-${m.state}" role="img" aria-label="${words}"></span><span class="run-title">${esc(m.title)}</span><time>${esc(m.at ? shortTime(m.at) : '')}</time>${m.text ? `<span class="run-more">${icon('expand')}</span>` : ''}</button>${body}</div>`;
    }
    // One line per message in the compact view: who, when, and the first line; the message opens from it.
    const open = m.pending || m.sent ? ' is-open' : '';
    const sum = `<button class="msg-sum" type="button" data-msg-open aria-expanded="${open ? 'true' : 'false'}">${whoMark(m)}<time>${esc(shortTime(m.at))}</time>${WITHHELD.test(m.text) ? withheldMark() : looksLikeData(m.text) ? `<span class="msg-withheld" role="img" aria-label="Data">${icon('code')}</span>` : ''}<span class="msg-first">${esc(firstLine(m))}</span></button>`;
    if (m.dir === 'in') {
      const quote = m.quote ? `<span class="msg-quote">${esc(quoteLead(m.quote))}</span>` : '';
      const photo = m.photos ? photosHTML(m) : '';
      return `<div class="msg msg-in${m.own === false ? ' is-other' : ''}${open}" title="${esc(when)}"${m.sentId ? ` data-sent-id="${esc(m.sentId)}"` : ''}>${chan}${sum}<div class="msg-body"><div class="msg-body-in">${m.from && named(m.from) ? `<span class="msg-from">${icon('user')}${esc(m.from)}</span>` : ''}<div class="bubble">${quote}${photo}${showText(m.text) ? renderFolded(m.text) : ''}</div>${m.sent ? sentMark(m.sent) : ''}${m.held ? `<span class="msg-held" role="img" aria-label="Held" title="Held">${icon('timers')}</span>` : ''}${trouble}</div></div></div>`;
    }
    return `<div class="msg msg-out${open}${m.stacked ? ' is-stack' : ''}" title="${esc(when)}">${chan}${sum}<div class="msg-body"><div class="msg-body-in">${botMark()}<article class="card-msg${m.pending ? ' is-pending' : ''}">
      ${m.pending ? '<span class="typing"><i></i><i></i><i></i></span>' : renderFolded(m.text)}
      ${dry || trouble ? `<footer class="msg-foot">${dry}${trouble}</footer>` : ''}
      ${m.pending ? '' : `<button class="code-btn msg-copy" type="button" data-msg-copy aria-label="Copy">${icon('copy')}</button>`}
    </article></div></div></div>`;
  }
  // The time of a compact line: just the clock, the day sits in the line's hover title.
  function shortTime(at) { return at ? new Date(at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; }
  // The marks of the compact line: a person for what the owner said, the bot's own picture for what it said.
  function whoMark(m) {
    if (m.dir === 'in') return `<span class="msg-who">${icon('user')}</span>`;
    const src = $('.strip-mark .brand-avatar')?.getAttribute('src') || '';
    return `<span class="msg-who">${src ? `<img class="msg-av" src="${esc(src)}" alt="" width="22" height="22">` : icon('chat')}</span>`;
  }
  // The bot's picture beside what it said, in the comfortable view (the compact line carries its own).
  function botMark() {
    const src = $('.strip-mark .brand-avatar')?.getAttribute('src') || '';
    return `<span class="msg-bot" aria-hidden="true">${src ? `<img src="${esc(src)}" alt="" width="24" height="24">` : icon('chat')}</span>`;
  }
  // The first line of a message, plain: no markup, no list marks, no quote.
  // The one-line quote of the message replied to ends on a whole word, never on dots or a dangling "and".
  function quoteLead(text) {
    return showTitle(text).replace(/\s*(?:…|\.{2,})\s*$/, '').replace(/[\s,;:]+(?:and|or|but|the|a|an|to|with|of|for|in|on)$/i, '').replace(/[\s,;:–—-]+$/, '');
  }
  function firstLine(m) {
    if (m.pending || WITHHELD.test(m.text)) return '';
    if (looksLikeData(m.text)) return '';
    const text = showText(m.text) || '';
    const line = text.split('\n').filter(l => !/^\s*(?:```|[{}[\]"])/.test(l)).map(l => l.replace(/<[^>]+>/g, '').replace(/^[\s>*•\-]+|^\d+[.)]\s+/g, '').replace(/[`*_]/g, '').trim()).find(Boolean) || '';
    return m.photos && !line ? '' : line;
  }

  // ---- density: comfortable cards or one line per message ------------------------------------------
  // One icon in every thread header switches the thread between the comfortable cards and a compact view
  // (tighter rhythm, a smaller type step, each message one line that opens on a click). Remembered per browser.
  const DENSITY_KEY = 'console.density';
  function readDensity() { try { return localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable'; } catch { return 'comfortable'; } }
  function setDensity(value, save = true) {
    document.body.dataset.density = value;
    $$('button[data-density]').forEach(b => b.setAttribute('aria-pressed', String(value === 'compact')));
    if (save) { try { localStorage.setItem(DENSITY_KEY, value); } catch { /* the choice just lasts this visit */ } }
  }
  setDensity(readDensity(), false);
  // The switch is one deliberate motion (duet.css body.is-density-anim): rows ease their height, type and spacing
  // together over about 300 ms, and the message that was in view stays where it was while the rows move.
  const DENSITY_MS = 300;
  function animateDensity(host) {
    const next = document.body.dataset.density === 'compact' ? 'comfortable' : 'compact';
    if (!host || matchMedia('(prefers-reduced-motion: reduce)').matches) { setDensity(next); return; }
    const top = host.getBoundingClientRect().top;
    const atBottom = host.scrollHeight - host.scrollTop - host.clientHeight < 80;
    const anchor = [...host.querySelectorAll('.thread-inner > .msg')].find(r => r.getBoundingClientRect().bottom > top + 4);
    const offset = anchor ? anchor.getBoundingClientRect().top - top : 0;
    document.body.classList.add('is-density-anim');
    setDensity(next);
    const started = performance.now();
    const hold = now => {
      if (atBottom) host.scrollTop = host.scrollHeight;
      else if (anchor && anchor.isConnected) host.scrollTop += anchor.getBoundingClientRect().top - top - offset;
      if (now - started < DENSITY_MS + 80) requestAnimationFrame(hold);
      else document.body.classList.remove('is-density-anim');
    };
    requestAnimationFrame(hold);
  }
  function threadHTML(list, opts) {
    let day = '';
    let lastChan = '';
    return list.map(m => {
      let head = '';
      const d = m.at ? dayWord(m.at) : '';
      if (d && d !== day) { day = d; lastChan = ''; head = `<div class="day-sep"><span>${esc(d)}</span></div>`; }
      const showChan = opts.showChan && m.chan !== lastChan;
      lastChan = m.chan;
      return head + msgHTML(m, { showChan });
    }).join('');
  }
  const seen = new WeakMap(); // host -> ids already drawn there, so only what is new eases in
  function drawThread(host, list, opts = {}) {
    list = collapseStatus(list.map(m => (m.dir === 'out' && !m.pending ? { ...m, text: stripReceipt(m.text) } : m)));
    const atBottom = host.scrollHeight - host.scrollTop - host.clientHeight < 80 || !host.dataset.drawn;
    const before = host.dataset.drawn ? (seen.get(host) || new Set()) : null;
    const more = list.length > D.shown ? `<div class="thread-more"><button class="button button-secondary button-small" type="button" data-thread-more>${icon('timers')}${list.length - D.shown}</button></div>` : '';
    const shown = list.filter(m => m.pending || m.dir === 'sys' || m.dir === 'run' || m.photos || showText(m.text)).slice(-D.shown);
    host.innerHTML = shown.length ? `<div class="thread-inner">${more}${threadHTML(shown, opts)}</div>` : `<div class="thread-empty">${icon(opts.emptyIcon || 'chat')}</div>`;
    const msgs = host.querySelectorAll('.thread-inner > .msg');
    shown.forEach((m, i) => { if (before && !before.has(m.id) && msgs[i]) msgs[i].classList.add('is-new'); });
    seen.set(host, new Set(shown.map(m => m.id)));
    host.setAttribute('aria-busy', 'false');
    host.dataset.drawn = '1';
    fitSoon();
    hydratePhotos(host);
    if (atBottom) requestAnimationFrame(() => { host.scrollTop = host.scrollHeight; });
  }

  function renderEverything() {
    const host = $('#everything-thread');
    if (!host) return;
    drawThread(host, withSent(messages(), '*'), { showChan: true });
    composer('everything', botTitle);
  }

  function renderChannel() {
    const name = state.channelKey;
    const list = withSent(messages().filter(m => m.chan === name), '*');
    const c = channels().find(x => x.name === name) || { name, surface: '' };
    $('#channel-title').textContent = name;
    $('#channel-mark').innerHTML = c.group ? icon('groups') : icon('user');
    document.title = `${name} · ${document.title.split(' · ').pop()}`;
    const g = groupFor(name);
    const more = $('#channel-more');
    more.hidden = !g;
    if (!g) { $('#channel-menu').hidden = true; more.setAttribute('aria-expanded', 'false'); }
    else renderChannelMenu(g);
    drawThread($('#channel-thread'), list, {});
    composer('channel', `#${name}`);
  }

  // A group channel's options are the Group chats page's own control: how the bot replies there.
  const MODES = [['natural', 'Natural'], ['mention', 'Mention only'], ['silent', 'Silent']];
  function renderChannelMenu(g) {
    const host = $('#channel-menu');
    const known = MODES.some(([v]) => v === g.response_mode);
    const modes = known ? MODES : [...MODES, [g.response_mode, g.response_mode]];
    host.innerHTML = `<div class="chan-menu-row"><span class="chan-menu-label">${icon('groups')}${esc(String(g.member_count || (g.members || []).length || 0))}</span>
      <div class="seg" role="group">${modes.map(([v, label]) => `<button type="button" class="seg-btn" data-group-mode="${esc(v)}" data-chat="${esc(g.chat_id)}" aria-pressed="${v === g.response_mode}">${esc(label)}</button>`).join('')}</div></div>`;
  }

  // ---- one workstream ------------------------------------------------------------------------------
  // Its thread is the API's: each session's messages in and out, its asks and their answers, in time
  // order. The chat a message came through is a small mark on it, not a place to go.
  function wsItems(data) {
    return (data?.items || []).map((i, n) => {
      if (i.dir === 'in') { const u = unwrap(i.text); return { id: `w${n}`, dir: 'in', chan: showTitle(i.chat || ''), at: i.at, from: u.from, text: u.text, quote: u.quote, photos: u.photos, refs: u.refs }; }
      if (i.dir === 'out') return { id: `w${n}`, dir: 'out', chan: showTitle(i.chat || ''), at: i.at, text: i.text, surface: i.surface || '' };
      return { id: `w${n}`, dir: 'sys', chan: '', at: i.at, kind: i.waiting ? '' : (i.kind || ''), text: i.text === '[withheld]' ? '' : i.text, status: i.waiting ? 'pending' : '' };
    }).filter(m => !(m.dir === 'sys' && m.status === 'pending' && !plainSentence(m.text)));
  }
  function chipName(s) {
    const t = cleanTitle(s.title);
    if (t && !/^untitled/i.test(t)) return wordCut(t, 30);
    const first = (D.wsThread?.items || []).find(i => i.session === s.id && i.dir === 'in');
    return wordCut(plainSentence(first?.text || '') || 'Session', 30);
  }
  function sessChip(s) {
    const st = { waiting: 'pending', running: 'running' }[s.mark] || taskState(s);
    return `<span class="ws-sess"><a href="/console/s/${encodeURIComponent(s.id)}" data-route="session" title="${esc(s.title)}"><span class="sess-dot dot-${st}"></span><span class="ws-sess-name">${esc(chipName(s))}</span></a><button class="ws-move" type="button" data-move-session="${esc(s.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Move to another workstream">${icon('merge')}</button></span>`;
  }
  function renderWsSessions(data) {
    const host = $('#ws-sessions');
    const all = data?.sessions || [];
    const cap = 6;
    const list = D.wsAllSessions ? all : all.slice(0, cap);
    fitSoon();
    host.innerHTML = list.length ? `<div class="ws-sess-row${D.wsAllSessions ? ' is-all' : ''}">${list.map(sessChip).join('')}${all.length > cap ? `<button class="ws-sess-more" type="button" data-ws-sessions-more aria-expanded="${D.wsAllSessions}" aria-label="${D.wsAllSessions ? 'Fewer sessions' : 'Every session'}">${icon(D.wsAllSessions ? 'close' : 'more')}</button>` : ''}</div>` : '';
  }
  async function renderWorkstream({ fetch = true } = {}) {
    const name = state.workstreamKey;
    const host = $('#ws-thread');
    if (D.wsName !== name) {
      D.wsThread = null; D.wsAllSessions = false;
      host.innerHTML = SKELETON; host.setAttribute('aria-busy', 'true'); delete host.dataset.drawn;
      $('#ws-sessions').innerHTML = '';
      $('#ws-menu').hidden = true;
    }
    $('#ws-title').textContent = name;
    document.title = `${name} · ${document.title.split(' · ').pop()}`;
    composer('workstream', name);
    if (fetch || !D.wsThread) {
      let data;
      try { data = await api(`/workstreams/thread?name=${encodeURIComponent(name)}&from=${FROM_CONSOLE}`); }
      catch (error) { if (state.workstreamKey === name) { host.innerHTML = `<div class="thread-empty">${icon('layers')}</div>`; host.setAttribute('aria-busy', 'false'); } throw error; }
      if (state.workstreamKey !== name) return;
      D.wsThread = data; D.wsName = name;
    }
    const data = D.wsThread;
    if (document.activeElement !== $('#ws-title')) $('#ws-title').textContent = data.name;
    $('#ws-mark').innerHTML = wsMark(data.state);
    renderWsSessions(data);
    drawThread(host, withSent(wsItems(data), `ws:${name}`), { showChan: true, emptyIcon: 'layers' });
  }

  function startRename() {
    const h = $('#ws-title');
    if (h.isContentEditable) return;
    if (h.dataset.full) h.textContent = h.dataset.full;
    h.contentEditable = 'true';
    h.dataset.before = h.textContent;
    h.focus();
    const range = document.createRange(); range.selectNodeContents(h);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  }
  async function finishRename(save) {
    const h = $('#ws-title');
    if (!h.isContentEditable) return;
    h.contentEditable = 'false';
    const before = h.dataset.before || '';
    const to = h.textContent.replace(/\s+/g, ' ').trim();
    if (!save || !to || to === before) { h.textContent = before; return; }
    try {
      const res = await post('/workstreams/rename', { name: before, to });
      if (res?.error) throw new Error(res.error);
      D.wsName = res.name; state.workstreamKey = res.name;
      D.dirty = true; await load(true); renderSide();
      navigate(`/console/w/${encodeURIComponent(res.name)}`, { replace: true });
    } catch (error) { h.textContent = before; showNotice(error.message, 'error', 8000); }
  }

  let moveMenu = null;
  function closeMove() { if (moveMenu) { moveMenu.btn.setAttribute('aria-expanded', 'false'); moveMenu.el.remove(); moveMenu = null; } }
  function openMove(btn) {
    closeMove();
    const here = btn.dataset.fromWs || D.wsThread?.name || '';
    const names = (D.workstreams || []).map(w => w.name).filter(n => n !== here);
    const el = document.createElement('div');
    el.className = 'move-menu'; el.setAttribute('role', 'menu');
    el.innerHTML = names.map(n => `<button type="button" role="menuitem" data-move-to="${esc(n)}">${esc(n)}</button>`).join('');
    document.body.appendChild(el);
    const r = btn.getBoundingClientRect();
    const w = 220;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    el.style.top = `${Math.min(innerHeight - 12 - Math.min(320, names.length * 34 + 12), r.bottom + 6)}px`;
    btn.setAttribute('aria-expanded', 'true');
    moveMenu = { el, btn, session: btn.dataset.moveSession };
    el.querySelector('button')?.focus();
  }
  async function doMove(to) {
    const m = moveMenu; closeMove();
    if (!m) return;
    try {
      const res = await post('/workstreams/move', { session: Number(m.session), to });
      if (res?.error) throw new Error(res.error);
      D.dirty = true; await load(true); renderSide();
      if (state.activeView === 'workstream') await renderWorkstream();
      if (state.activeView === 'session') await renderSession();
    } catch (error) { showNotice(error.message, 'error', 8000); }
  }

  async function renderSession({ fetch = true } = {}) {
    const id = state.sessionId;
    const host = $('#session-thread');
    const form = $('[data-composer="session"]');
    const msgForm = $('[data-composer="sessionmsg"]');
    if (id === 'new') {
      msgForm.hidden = true;
      $('#session-title').textContent = 'New session';
      $('#session-meta').innerHTML = '';
      host.innerHTML = `<div class="thread-empty">${icon('code')}</div>`;
      host.setAttribute('aria-busy', 'false');
      form.hidden = false;
      $('#session').classList.add('is-new');
      if (!form.dataset.built) {
        form.dataset.built = '1';
        form.innerHTML = `<div class="composer-box">
          <input class="composer-repo" name="repo" aria-label="Repository" placeholder="owner/repo" required>
          <div class="repo-chips" data-repo-chips></div>
          <textarea name="text" rows="1" aria-label="Change" placeholder="Change" required></textarea>
          <div class="composer-row"><span class="composer-spacer"></span><button class="send-btn" type="submit" aria-label="Start">${icon('send')}</button></div></div>`;
      }
      // The last repositories typed here, then those of recent code-change sessions.
      const seen = (D.tasks || []).map(t => String(t.title || '').match(/\bCode change in ([\w.-]+\/[\w.-]+)/i)?.[1]).filter(Boolean);
      const repos = [...new Set([...lastRepos(), ...seen])].slice(0, 5);
      $('[data-repo-chips]', form).innerHTML = repos.map(r => `<button type="button" class="scope-chip repo-chip" data-repo-pick="${esc(r)}">${esc(r)}</button>`).join('');
      $('[name="repo"]', form).focus();
      return;
    }
    $('#session').classList.remove('is-new');
    form.hidden = true;
    msgForm.hidden = false;
    composer('sessionmsg', '');
    if (D.sessionId !== String(id) || !D.sessionTask) {
      host.innerHTML = '';
      host.setAttribute('aria-busy', 'true');
      delete host.dataset.drawn;
    }
    let task;
    if (!fetch && D.sessionTask && D.sessionId === String(id)) task = D.sessionTask;
    else {
      const [t, running] = await Promise.all([api(`/tasks/${encodeURIComponent(id)}`), api('/requests?state=running').catch(() => null)]);
      task = t; if (Array.isArray(running)) D.requests = running;
    }
    if (String(state.sessionId) !== String(id)) return;
    D.sessionTask = task; D.sessionId = String(id);
    $('#session-title').textContent = sideName(task);
    const tmux = (D.requests || []).find(r => (task.runs || []).some(x => String(x.id) === String(r.id)) && r.tmux)?.tmux;
    const st = taskState(task);
    const wsName = task.workstream || (D.tasks || []).find(x => String(x.id) === String(task.id))?.workstream || '';
    $('#session-meta').innerHTML = `${wsName ? `<a class="ws-chip" href="/console/w/${encodeURIComponent(wsName)}" data-route="workstream">${icon('layers')}<span>${esc(wsName)}</span></a><button class="side-icon" type="button" data-move-session="${esc(task.id)}" data-from-ws="${esc(wsName)}" aria-haspopup="menu" aria-expanded="false" aria-label="Move to another workstream">${icon('merge')}</button>` : ''}<span class="sess-dot dot-${st}" aria-label="${esc({ pending: 'Waiting', running: 'Running', failed: 'Failed', done: 'Done', neutral: 'Open' }[st])}"></span>${tmux ? `<button class="side-icon" type="button" data-copy-text="tmux attach -t ${esc(tmux)}" aria-label="Copy the attach command">${icon('terminal')}</button>` : ''}`;
    // A run that answered without the outbox says so in its "done" line: "<title> -> <answer>".
    const said = new Set((task.events || []).filter(e => e.kind === 'outbound').map(e => Math.round(e.created_at)));
    const evs = (task.events || []).filter(e => e.kind === 'inbound' || e.kind === 'outbound'
      || (e.kind === 'done' && String(e.text || '').includes(' -> ') && ![0, 1, 2].some(d => said.has(Math.round(e.created_at) + d) || said.has(Math.round(e.created_at) - d))))
      .map(e => e.kind === 'done' ? { ...e, kind: 'outbound', text: String(e.text).split(' -> ').slice(1).join(' -> ') } : e);
    const list = evs.map((e, i) => {
      const kind = String(e.kind || '');
      let text = String(e.text || '');
      if (kind === 'inbound') { const u = unwrap(text); return { id: `e${i}`, dir: 'in', chan: '', at: e.created_at, from: u.from, text: u.text, quote: u.quote, photos: u.photos, refs: u.refs }; }
      if (kind === 'outbound') {
        const m = text.match(/^To (.+?) on ([A-Za-z]+): ([\s\S]*)$/);
        return { id: `e${i}`, dir: 'out', chan: m ? showTitle(m[1]) : '', at: e.created_at, text: m ? m[3] : text, surface: m ? m[2] : '' };
      }
      return { id: `e${i}`, dir: 'sys', chan: '', at: e.created_at, text: cleanTitle(text), kind: sentence(kind) };
    });
    // A session that has runs but no messages (Goals, a scheduled job) shows its runs as the thread.
    if (!list.length && (task.runs || []).length) {
      const runs = [...task.runs].sort((a, b) => (a.created_at || 0) - (b.created_at || 0)).map(r => ({
        id: `r${r.id}`, dir: 'run', chan: '', at: r.created_at, state: runState(r.state),
        title: plainSentence(cleanTitle(r.summary || ''), 90) || cleanTitle(r.summary || '') || 'Run', text: plainSentence(r.outcome?.text || '', 200) }));
      drawThread(host, runs, { emptyIcon: 'terminal' });
      return;
    }
    drawThread(host, withSent(list, `s:${id}`), { emptyIcon: 'terminal' });
  }
  function runState(state) {
    const s = String(state || '').toLowerCase();
    if (['done', 'approved', 'finished'].includes(s)) return 'done';
    if (['failed', 'rejected', 'expired', 'cancelled'].includes(s)) return 'failed';
    if (['pending', 'waiting', 'queued'].includes(s)) return 'pending';
    if (['running', 'approved_running'].includes(s)) return 'running';
    return 'neutral';
  }
  function sentence(kind) { const t = kind.replace(/_/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : ''; }

  function lastRepos() { try { const a = JSON.parse(localStorage.getItem('console.repos') || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 5) : []; } catch { return []; } }
  function rememberRepo(repo) { try { localStorage.setItem('console.repos', JSON.stringify([repo, ...lastRepos().filter(r => r !== repo)].slice(0, 5))); } catch { /* not remembered */ } }

  // ---- composer ---------------------------------------------------------------------------------
  function composer(name, placeholder) {
    const form = $(`[data-composer="${name}"]`);
    if (!form) return;
    if (!form.dataset.built) {
      form.dataset.built = '1';
      const speech = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
      form.innerHTML = `<div class="composer-box">
        <textarea name="text" rows="1" aria-label="Message"></textarea>
        <div class="composer-row">
          <span class="composer-spacer"></span>
          ${speech ? `<button class="composer-icon" type="button" data-mic aria-label="Dictate">${icon('mic')}</button>` : ''}
          <button class="send-btn" type="submit" aria-label="Send">${icon('send')}</button>
        </div></div>`;
    }
    $('textarea', form).placeholder = placeholder;
  }

  async function send(form) {
    const name = form.dataset.composer;
    const area = $('textarea', form);
    const text = area.value.trim();
    if (!text) return;
    if (name === 'session') {
      const repo = $('[name="repo"]', form).value.trim();
      const btn = $('.send-btn', form); btn.disabled = true;
      try {
        const res = await post('/code/change', { repo, change: text });
        if (!res.ok) { showNotice(res.error || 'Not started', 'error', 8000); return; }
        rememberRepo(repo); area.value = ''; $('[name="repo"]', form).value = '';
        D.dirty = true; await load(true); renderSide();
        const task = (D.tasks || []).find(t => (t.runs || []).some(r => String(r.id) === String(res.request)));
        if (task) navigate(`/console/s/${encodeURIComponent(task.id)}`);
      } catch (error) { showNotice(error.message, 'error', 8000); } finally { btn.disabled = false; }
      return;
    }
    area.value = ''; autosize(area);
    const ctx = name === 'workstream' ? { key: `ws:${state.workstreamKey}`, workstream: state.workstreamKey }
      : name === 'sessionmsg' ? { key: `s:${state.sessionId}`, task: state.sessionId } : { key: '*' };
    deliver({ text, ...ctx });
  }

  // ---- what was typed: pending, sent, running, answered, failed ---------------------------------------
  // The message shows at once as pending; the server takes it into the same inbox as the owner's Telegram messages
  // (sent); the bot's reply is read back with everything else. Until it lands a typing mark stands where the
  // reply will be; a delivery that fails shows a failed mark with a retry control. A sent message drops out of
  // this list as soon as the thread itself holds it and its reply (or after 20 minutes).
  const SENT_HOLD_S = 20 * 60;
  const same = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim();
  function newClientId() { return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/[^a-z0-9-]/gi, ''); }
  async function deliver(item) {
    const entry = { cid: newClientId(), text: item.text, key: item.key, workstream: item.workstream, task: item.task, at: Date.now() / 1000, state: 'pending', event: null, error: '' };
    D.sent.push(entry);
    redraw();
    try {
      const res = await post('/owner/message', { text: entry.text, client_id: entry.cid, workstream: entry.workstream, task: entry.task });
      if (!res || res.ok === false) throw new Error(res?.error || 'Not sent');
      entry.state = 'sent'; entry.event = res.event || null;
      watchSent();
    } catch (error) { entry.state = 'failed'; entry.error = error.message; }
    redraw();
  }
  function retrySent(cid) {
    const old = D.sent.find(e => e.cid === cid);
    if (!old) return;
    D.sent = D.sent.filter(e => e !== old);
    deliver({ text: old.text, key: old.key, workstream: old.workstream, task: old.task });
  }
  // Read the inbox event of each sent message: the server's own word on whether the turn failed.
  function syncSent() {
    const events = new Map();
    for (const lane of D.inbox?.lanes || []) for (const e of lane.events || []) events.set(e.id, e);
    for (const e of D.sent) {
      const ev = e.event && events.get(e.event);
      if (ev && ev.status === 'failed' && e.state !== 'failed') { e.state = 'failed'; e.error = ev.error || ''; }
    }
  }
  // Merge the typed messages that the server's list does not yet hold into a thread's list.
  function withSent(list, key) {
    syncSent();
    const now = Date.now() / 1000;
    const out = list.slice();
    for (const e of D.sent.filter(x => x.key === key)) {
      const held = list.some(m => m.dir === 'in' && same(m.text, e.text) && m.at >= e.at - 60);
      const answered = list.some(m => m.dir === 'out' && m.at > e.at && (key !== '*' || /console/i.test(m.surface || '') || (D.owner && m.chan === D.owner)));
      if (held && (answered || e.state === 'failed')) { e.done = true; }
      if (!held || e.state === 'failed') out.push({ id: `sent-${e.cid}`, dir: 'in', chan: key === '*' ? (D.owner || 'Owner') : '', at: e.at, text: e.text, sent: e.state, sentId: e.cid });
      if (!answered && e.state !== 'failed' && e.state !== 'pending' && now - e.at < SENT_HOLD_S) out.push({ id: `wait-${e.cid}`, dir: 'out', chan: key === '*' ? (D.owner || 'Owner') : '', at: Math.max(e.at, now - 0.001) + 0.001, text: '', pending: true });
    }
    D.sent = D.sent.filter(e => !e.done && Date.now() / 1000 - e.at < SENT_HOLD_S * 3);
    return out.sort((a, b) => a.at - b.at);
  }
  function sentMark(state) {
    if (state === 'failed') return `<span class="msg-state is-failed"><span class="msg-trouble" aria-label="Failed"></span><button class="code-btn msg-retry" type="button" data-retry aria-label="Send again">${icon('refresh')}</button></span>`;
    if (state === 'pending') return `<span class="msg-state is-pending" role="img" aria-label="Sending"></span>`;
    return `<span class="msg-state is-sent" role="img" aria-label="Sent">${icon('check')}</span>`;
  }
  // While a reply is awaited the thread follows the server every few seconds.
  function watchSent() {
    if (D.pollTimer) return;
    D.pollTimer = setInterval(async () => {
      if (!D.sent.some(e => e.state === 'sent')) { clearInterval(D.pollTimer); D.pollTimer = 0; return; }
      try {
        await load(true);
        if (state.activeView === 'workstream') await renderWorkstream();
        else if (state.activeView === 'session' && state.sessionId !== 'new') await renderSession();
        else redraw();
      } catch { /* the next beat tries again */ }
    }, 3000);
  }

  function autosize(area) {
    area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight, 240)}px`;
    area.form?.classList.toggle('has-text', !!area.value.trim());
  }

  function redraw() {
    renderSide();
    if (state.activeView === 'everything') renderEverything();
    if (state.activeView === 'channel') renderChannel();
    if (state.activeView === 'workstream') renderWorkstream({ fetch: false }).catch(() => {});
    if (state.activeView === 'session' && state.sessionId !== 'new' && D.sessionTask) renderSession({ fetch: false }).catch(() => {});
  }

  // Older messages join the thread when it is scrolled back near its top; the reading position holds.
  let olderBusy = false;
  async function showOlder(host) {
    if (olderBusy || !host.querySelector('[data-thread-more]')) return;
    olderBusy = true;
    const fromBottom = host.scrollHeight - host.scrollTop;
    D.shown += 100;
    try {
      if ((state.activeView === 'everything' || state.activeView === 'channel') && D.shown * 2 > LIST_ROWS) await load(true);
      redraw();
      await new Promise(r => requestAnimationFrame(r));
      host.scrollTop = host.scrollHeight - fromBottom;
    } catch { /* the button still shows them */ } finally { olderBusy = false; }
  }
  document.addEventListener('scroll', event => {
    const host = event.target;
    if (host instanceof Element && host.matches('#everything-thread, #ws-thread, #session-thread, #channel-thread') && host.scrollTop < 160) showOlder(host);
  }, true);

  // ---- events -------------------------------------------------------------------------------------
  document.addEventListener('submit', event => {
    const form = event.target.closest('form.composer');
    if (!form) return;
    event.preventDefault();
    send(form);
  });
  document.addEventListener('keydown', event => {
    if (event.target.id === 'ws-title' && event.target.isContentEditable) {
      if (event.key === 'Enter') { event.preventDefault(); finishRename(true); }
      if (event.key === 'Escape') { event.preventDefault(); finishRename(false); }
      return;
    }
    if (event.key === 'Escape' && moveMenu) { const b = moveMenu.btn; closeMove(); b.focus(); return; }
    const area = event.target.closest?.('form.composer textarea');
    if (area && event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); area.form.requestSubmit(); }
  });
  document.addEventListener('input', event => {
    const area = event.target.closest?.('form.composer textarea');
    if (area) autosize(area);
    if (event.target.id === 'channel-search') { D.query = event.target.value; renderSide(); }
  });
  document.addEventListener('focusout', event => { if (event.target.id === 'ws-title') finishRename(true); });
  document.addEventListener('click', async event => {
    const t = event.target;
    const askMark = t.closest('#approvals .request-ask .pill');
    if (askMark && document.body.dataset.side === 'main') { event.stopPropagation(); askMark.parentElement.classList.toggle('is-open'); return; }
    const moveTo = t.closest('[data-move-to]');
    if (moveTo) { doMove(moveTo.dataset.moveTo); return; }
    const moveBtn = t.closest('[data-move-session]');
    if (moveBtn) { event.preventDefault(); if (moveMenu && moveMenu.btn === moveBtn) closeMove(); else openMove(moveBtn); return; }
    if (moveMenu && !t.closest('.move-menu')) closeMove();
    if (t.closest('[data-ws-rename]') && !$('#ws-title').isContentEditable) { startRename(); return; }
    if (t.closest('[data-ws-rename-start]')) { $('#ws-menu').hidden = true; $('#ws-more').setAttribute('aria-expanded', 'false'); startRename(); return; }
    if (t.closest('#ws-more')) {
      const menu = $('#ws-menu'); menu.hidden = !menu.hidden;
      $('#ws-more').setAttribute('aria-expanded', String(!menu.hidden));
      return;
    }
    if (t.closest('[data-ws-archive]')) {
      const name = state.workstreamKey;
      try {
        const res = await post('/workstreams/archive', { name });
        if (res?.error) throw new Error(res.error);
        D.dirty = true; await load(true); renderSide(); navigate('/console/');
      } catch (error) { showNotice(error.message, 'error', 8000); }
      return;
    }
    if (t.closest('[data-ws-sessions-more]')) { D.wsAllSessions = !D.wsAllSessions; renderWsSessions(D.wsThread); return; }
    if (t.closest('[data-side-collapse]')) { slideSide(); document.body.classList.add('side-closed'); document.body.classList.remove('side-open'); return; }
    if (t.closest('[data-side-open]')) {
      if (matchMedia('(max-width: 760px)').matches) document.body.classList.toggle('side-open');
      else { slideSide(); document.body.classList.remove('side-closed'); }
      return;
    }
    if (t.closest('#side a[href]') && matchMedia('(max-width: 760px)').matches) document.body.classList.remove('side-open');
    const back = t.closest('[data-side-back]');
    if (back) { event.preventDefault(); navigate(state.lastMainPath || '/console/', { shell: true }); return; }
    const searchToggle = t.closest('[data-channel-search-toggle]');
    if (searchToggle) {
      const box = $('[data-channel-search]');
      box.hidden = !box.hidden;
      searchToggle.setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) $('#channel-search').focus(); else { D.query = ''; $('#channel-search').value = ''; renderSide(); }
      return;
    }
    const sort = t.closest('[data-channel-sort]');
    if (sort) { D.sort = D.sort === 'recent' ? 'name' : 'recent'; sort.setAttribute('aria-pressed', String(D.sort === 'name')); renderSide(); return; }
    if (t.closest('#channel-more')) {
      const menu = $('#channel-menu');
      menu.hidden = !menu.hidden;
      $('#channel-more').setAttribute('aria-expanded', String(!menu.hidden));
      return;
    }
    const mode = t.closest('[data-group-mode]');
    if (mode) {
      const g = (D.groups || []).find(x => x.chat_id === mode.dataset.chat);
      if (!g || g.response_mode === mode.dataset.groupMode) return;
      const before = g.response_mode;
      g.response_mode = mode.dataset.groupMode; renderChannelMenu(g);
      try { const res = await post('/groups/mode', { chat_id: g.chat_id, response_mode: g.response_mode }); if (res?.groups) { D.groups = res.groups; state.groups = res.groups; } renderChannelMenu(groupFor(state.channelKey) || g); showNotice('Group chat mode saved.'); }
      catch (error) { g.response_mode = before; renderChannelMenu(g); showNotice(error.message, 'error', 8000); }
      return;
    }
    const dens = t.closest('button[data-density]');
    if (dens) { animateDensity(dens.closest('.chat-view')?.querySelector('.thread')); return; }
    const thumb = t.closest('.photo-thumb.has-img');
    if (thumb) { const on = !thumb.classList.contains('is-big'); thumb.classList.toggle('is-big', on); thumb.setAttribute('aria-expanded', String(on)); return; }
    const runOpen = t.closest('[data-run-open]');
    if (runOpen) { const row = runOpen.closest('.msg-run'); const on = !row.classList.contains('is-open'); row.classList.toggle('is-open', on); runOpen.setAttribute('aria-expanded', String(on)); return; }
    const openMsg = t.closest('[data-msg-open]');
    if (openMsg) {
      const row = openMsg.closest('.msg');
      const on = !row.classList.contains('is-open');
      row.classList.toggle('is-open', on);
      openMsg.setAttribute('aria-expanded', String(on));
      return;
    }
    const pick = t.closest('[data-repo-pick]');
    if (pick) { const f = pick.closest('form'); $('[name="repo"]', f).value = pick.dataset.repoPick; $('textarea', f).focus(); return; }
    const retry = t.closest('[data-retry]');
    if (retry) { const id = retry.closest('.msg')?.dataset.sentId; if (id) retrySent(id); return; }
    const mic = t.closest('[data-mic]');
    if (mic) { dictate(mic); return; }
    const fold = t.closest('[data-fold-toggle]');
    if (fold) {
      const rest = fold.parentElement.querySelector('.fold-rest');
      const open = rest.hidden;
      rest.hidden = !open;
      fold.setAttribute('aria-expanded', String(open));
      fold.classList.toggle('is-open', open);
      return;
    }
    const expand = t.closest('[data-code-expand]');
    if (expand) { expand.closest('.code-block').classList.toggle('is-open'); return; }
    const copy = t.closest('[data-code-copy], [data-msg-copy], [data-copy-text]');
    if (copy) {
      const text = copy.dataset.copyText || (copy.closest('.code-block')?.querySelector('pre')?.innerText) || copy.closest('.card-msg')?.innerText || '';
      try { await navigator.clipboard.writeText(text.trim()); copy.classList.add('is-copied'); setTimeout(() => copy.classList.remove('is-copied'), 1200); } catch { /* clipboard off */ }
      return;
    }
    if (t.closest('[data-thread-more]')) { const host = t.closest('#everything-thread, #ws-thread, #session-thread, #channel-thread'); if (host) showOlder(host); else { D.shown += 100; redraw(); } }
    if (t.closest('[data-sessions-more]')) { D.allSessions = !D.allSessions; renderSide(); return; }
    if (t.closest('[data-workstreams-more]')) { D.allWs = !D.allWs; renderSide(); return; }
    if (t.closest('[data-new-conversation]')) { openNewConversation(t.closest('[data-new-conversation]')); return; }
    if (t.closest('[data-channels-more]')) { event.preventDefault(); D.allChannels = !D.allChannels; renderSide(); }
  });

  let recognizer = null;
  function dictate(button) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return;
    if (recognizer) { recognizer.stop(); return; }
    const area = $('textarea', button.closest('form'));
    const start = area.value;
    recognizer = new Rec();
    recognizer.interimResults = true;
    recognizer.continuous = true;
    recognizer.onresult = e => { area.value = `${start}${start ? ' ' : ''}${[...e.results].map(r => r[0].transcript).join('')}`; autosize(area); };
    recognizer.onend = () => { recognizer = null; button.classList.remove('is-live'); };
    button.classList.add('is-live');
    recognizer.start();
  }

  // ---- public -------------------------------------------------------------------------------------
  async function refresh(view, { throwOnError = false } = {}) {
    try {
      if (view === 'workstream' || view === 'session') {
        // These views read their own thread first (asked before anything else), then the sidebar's lists.
        // They never wait on the inbox and outbox, which only Everything draws.
        const thread = view === 'workstream' ? renderWorkstream() : renderSession();
        const side = loadSide().then(() => renderSide());
        await Promise.all([thread, side]);
        return;
      }
      await load(true);
      renderSide();
      if (view === 'everything') renderEverything();
      if (view === 'channel') renderChannel();
      if (view === 'workstream') await renderWorkstream();
      if (view === 'session') await renderSession();
    } catch (error) {
      if (throwOnError) throw error;
      showNotice(error.message, 'error');
    }
  }
  function invalidate() {
    D.dirty = true;
    clearTimeout(D.timer);
    D.timer = setTimeout(async () => {
      const typing = document.activeElement?.closest?.('form.composer');
      try {
        if (state.activeView === 'everything' || state.activeView === 'channel') await load(true);
        else await loadSide();
        renderSide();
        if (!typing && CHAT_VIEWS.has(state.activeView)) {
          if (state.activeView === 'session') { if (state.sessionId !== 'new') await renderSession(); }
          else if (state.activeView === 'workstream') { renderSide(); await renderWorkstream(); }
          else redraw();
        }
      } catch { /* the next event tries again */ }
    }, 900);
  }
  function onRoute() {
    $('#channel-menu') && ($('#channel-menu').hidden = true);
    $('#channel-more')?.setAttribute('aria-expanded', 'false');
    D.shown = 60;
    const ch = $('#channel-thread'); if (ch) delete ch.dataset.drawn;
    const ev = $('#everything-thread'); if (ev) delete ev.dataset.drawn;
    closeMove();
    const wt = $('#ws-thread'); if (wt) delete wt.dataset.drawn;
    $$('#side-workstreams [data-ws-key]').forEach(a => {
      if (state.activeView === 'workstream' && a.dataset.wsKey === state.workstreamKey) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $$('#side-sessions [data-session-id]').forEach(a => {
      if (state.activeView === 'session' && a.dataset.sessionId === String(state.sessionId)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function sideCacheKey() { return `console.side.${new URL(location.href).searchParams.get('bot') || 'blatbot'}`; }
  function readSideCache() { try { return JSON.parse(localStorage.getItem(sideCacheKey()) || 'null'); } catch { return null; } }
  function writeSideCache() { try { localStorage.setItem(sideCacheKey(), JSON.stringify({ workstreams: D.workstreams, tasks: (D.tasks || []).slice(0, 60).map(t => ({ id: t.id, title: t.title, state: t.state, updated_at: t.updated_at, workstream: t.workstream, runs: [] })) })); } catch { /* no storage: the sidebar just fills from the network */ } }
  async function loadSide() {
    const [tasks, workstreams] = await Promise.all([api(`/tasks?from=${FROM_CONSOLE}`), api('/workstreams?manual=1').catch(() => ({ workstreams: [] }))]);
    D.tasks = Array.isArray(tasks) ? tasks : []; D.workstreams = Array.isArray(workstreams?.workstreams) ? workstreams.workstreams : [];
    writeSideCache();
  }
  async function boot() {
    try { const owner = localStorage.getItem(OWNER_KEY()); if (owner) setUser(owner); } catch { /* the bot list names the owner */ }
    const cached = readSideCache();
    if (cached && !D.workstreams) { D.workstreams = cached.workstreams || []; D.tasks = cached.tasks || []; renderSide(); }
    if (CHAT_VIEWS.has(state.activeView)) return; // its refresh asks for the sidebar with its own content
    try { await loadSide(); renderSide(); } catch { /* the sidebar fills on the next event */ }
  }
  // The owner at the sidebar foot is drawn from the last known name at once (never a blank disc), then
  // from the bot list when it arrives.
  const OWNER_KEY = () => `console.owner.${new URL(location.href).searchParams.get('bot') || 'blatbot'}`;
  function setUser(name) {
    const n = String(name || '').trim();
    const av = $('#side-user-avatar');
    if (n) D.owner = n.split(/\s+/)[0];
    if (!n || !av) return;
    try { localStorage.setItem(OWNER_KEY(), n); } catch { /* drawn again next visit */ }
    av.outerHTML = avatar(n).replace('class="avatar"', 'id="side-user-avatar" class="avatar"');
    $('#side-user-name').textContent = n.split(/\s+/)[0];
  }
  return { refresh, invalidate, onRoute, boot, renderSide, setUser, owner: () => D.owner || '' };
}
