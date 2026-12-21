// The Goals view: outcomes Blatbot keeps working toward after any one run ends. Rows share
// columns with their heading (the goal, a meter against its target, its status, the next step,
// when it was last checked, when it is due); a click opens a side panel that pushes the page
// over with the outcome, the metric's history, the checklist, the log and the linked asks and
// runs. Status, target, due and cadence change by clicking the value. Loaded by console.js.

const STATUS = {
  proposed: { word: 'Proposed', tone: 'muted', mark: 'M12 7.5v5M12 15.8v.4' },
  active: { word: 'Active', tone: 'running', mark: 'M12 7.5V12l3 2' },
  waiting: { word: 'Waiting', tone: 'waiting', mark: 'M7 12h8M12 8l4 4-4 4' },
  blocked: { word: 'Blocked', tone: 'waiting', mark: 'M8.5 12h7' },
  paused: { word: 'Paused', tone: 'muted', mark: 'M10 8.5v7M14 8.5v7' },
  met: { word: 'Met', tone: 'done', mark: 'M8.5 12.5l2.6 2.6 4.6-5' },
  dropped: { word: 'Dropped', tone: 'muted', mark: 'M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6' },
};
const CHOOSABLE = ['active', 'paused', 'met', 'dropped'];
const SETTING_ORDER = ['GATE_GOALS', 'GOAL_HEARTBEAT_MIN', 'GOAL_RUNS_PER_HOUR', 'GOAL_PROPOSALS'];
const SETTING_NAMES = { GATE_GOALS: 'Goals', GOAL_HEARTBEAT_MIN: 'Heartbeat', GOAL_RUNS_PER_HOUR: 'Runs per hour', GOAL_PROPOSALS: 'Proposals' };
const SETTING_UNITS = { GOAL_HEARTBEAT_MIN: 'min' };
const ORIGIN_ICON = { stated: 'user', implied: 'runs', proposed: 'auto', owner: 'user', console: 'settings' };
const EVENT_ICON = { created: 'plus', progress: 'chart', step: 'runs', blocked: 'stuck', ask: 'approvals', met: 'check',
  check: 'refresh', signal: 'inbox', note: 'notes', status: 'settings', off_track: 'stuck', on_track: 'check',
  linked: 'plug', unblocked: 'check', proposed: 'auto', declined: 'trash' };

// A tool's own name (connection_add) reads as words.
const plainWords = text => String(text || '').replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, m => m.replace(/_/g, ' '));

// A goal set by the owner (its origin is the owner's first name, as the page knows it) shows the person icon.
export function originIconFor(by, owner) {
  const who = String(owner || '').trim().toLowerCase();
  if (who && String(by || '').trim().toLowerCase() === who) return 'user';
  return ORIGIN_ICON[by] || 'check';
}

export function initGoals(ctx) {
  const { api, post, icon, relTime, formatTime, showNotice } = ctx;
  const originIcon = by => originIconFor(by, ctx.ownerName && ctx.ownerName());
  const esc = ctx.escapeHTML;
  const g = { data: null, panel: null, editing: '', choosing: false, busy: new Set(), help: new Set(), folds: new Set(), card: null, loop: null, loopAt: 0, loopBusy: false,
    pressing: new Map(), notStarted: new Map(), results: new Set(), pollTimer: 0, answering: new Map(), talk: new Map(), talkOpen: new Set(), talkTimer: 0, pending: [], shaping: '', shapeEdge: '', addAfter: new Map(), pan: new Map(), cardW: 0, resizeT: 0 };

  const stamp = status => {
    const s = STATUS[status] || STATUS.proposed;
    return `<span class="prep-stamp is-${s.tone} st-${esc(String(status))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="in" cx="12" cy="12" r="8"/><path d="${s.mark}"/></svg><b>${esc(s.word)}</b></span>`;
  };
  const num = v => (v == null || v === '' ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));
  // hours in a fixed column: whole hours from ten up, one decimal below
  const hrs = v => num(Math.abs(Number(v)) >= 10 ? Math.round(Number(v)) : Math.round(Number(v) * 10) / 10);
  const meter = goal => {
    const p = goal.progress;
    const m = goal.metric || {};
    const value = m.target != null && m.current != null ? `${num(m.current)} / ${num(m.target)}` : p == null ? '–' : `${Math.round(p * 100)}%`;
    const width = p == null ? 0 : Math.max(0, Math.min(1, p)) * 100;
    return `<span class="goal-meter${goal.status === 'met' ? ' is-met' : ''}${goal.off_track ? ' is-off' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(width)}" aria-label="${esc(goal.title)}"><i><b style="width:${width}%"></b></i><span>${esc(value)}</span></span>`;
  };
  const ago = ts => (ts ? relTime(ts) : '–');
  // The table shows a next step's first sentence (or its first whole clause when that sentence is long); the
  // whole step is in the goal's side panel. Never a cut word or a trailing "...".
  const stepLead = text => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const first = (t.match(/^.*?[.!?](?=\s|$)/) || [t])[0];
    if (first.length <= 110) return first;
    const clauses = [...first.slice(0, 110).matchAll(/[,;:\u2014](?=\s)/g)];
    return clauses.length ? first.slice(0, clauses[clauses.length - 1].index) : first;
  };
  const due = ts => (ts ? formatTime(ts) : '–');

  function frame() {
    const host = document.getElementById('goals-content');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = '<div id="goal-list-card" class="goal-cards"></div><section class="card" id="goal-settings-card"></section>';
    return host;
  }

  // ---- The goals (the owner, 2026-12-20: "goals should open... goals", "showing the goals, their steps, their
  // progress") ------------------------------------------------------------------------------------------------
  // A goal being worked toward is a card: its name, its status when it is not simply under way, its meter, then its
  // steps, done ones ticked and the next one marked. A goal that is blocked says what blocks it on its first row.
  // Goals no longer worked toward (dropped, met, paused) and ones only proposed sit under their own folded bands,
  // as rows. A card or a row opens the goal's side panel.
  const LIVE = new Set(['active', 'waiting', 'blocked']);
  const REST = [['proposed', 'Proposed', 'auto'], ['paused', 'Paused', 'timers'], ['met', 'Met', 'done'], ['dropped', 'Dropped', 'trash']];
  // Everything on a card is a control (the owner, 2026-12-20: "i want to be able to manipulate goals when i click on
  // the various items"). A step's box ticks it; a step's words, and the goal's name, change in place (Enter keeps,
  // Escape leaves, a step left empty is removed, its trash removes it); the plus under the steps adds one; the status
  // mark opens the statuses to choose from; a blocked goal's first row has Unblock. The chevron at the card's end
  // opens the goal's side panel with the rest.
  const editing = (goal, kind, k) => g.card && g.card.id === goal.id && g.card.kind === kind && (k == null || g.card.k === k);

  // ---- Work, started from the card (the owner, 2026-12-21: "like actually being able to interface witih them",
  // "and perhaps being able to fire some off") -------------------------------------------------------------------
  // Run on a card starts work on the goal now; Run at the end of a step starts that step's own run. A press is one
  // event into the gateway's inbox (POST /goals/fire); the button turns into its running mark at once and cannot be
  // pressed again while the press is on its way or the run is open. When a run ends its outcome is a mark (done,
  // failed, on you, stopped); the mark opens the run's own line in place.
  const RUN_MARK = {
    done: { word: 'Done', tone: 'done', path: 'M8.5 12.5l2.6 2.6 4.6-5' },
    failed: { word: 'Failed', tone: 'failed', path: 'M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6' },
    yes: { word: 'Waiting on you', tone: 'waiting', path: 'M7 12h8M12 8l4 4-4 4' },
    declined: { word: 'Stopped', tone: 'muted', path: 'M8.5 12h7' },
    none: { word: 'Not started', tone: 'muted', path: 'M12 7.5v5M12 15.8v.4' },
    times: { word: 'Times', tone: 'muted', path: 'M12 8v4l2.5 2' },
  };
  const stepId = (c, k) => c.id || `s${k + 1}`;
  const pressKey = (id, sid) => (sid ? `${id}:${sid}` : `${id}`);
  const queuedFor = (goal, sid) => ((goal.drive || {}).queued || []).some(q => (q.step || '') === (sid || ''));
  const starting = (goal, sid) => g.pressing.has(pressKey(goal.id, sid)) || queuedFor(goal, sid);
  const spinner = label => `<span class="goal-spin" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8"/></svg></span>`;
  function runMark(key, state, open) {
    const m = RUN_MARK[state];
    if (!m) return '';
    return `<button type="button" class="goal-mark is-${m.tone}" data-card-result="${key}" aria-expanded="${open}" aria-label="${esc(m.word)}" title="${esc(m.word)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="${m.path}"/></svg></button>`;
  }
  // What a run came to, opened in place under its row (prose after a click may run over lines).
  // What a run came to, opened in place under its row (prose after a click may run over lines): its own line, then
  // the real things it made, each a link with its mark (a pull request, a draft, a file, a page), never an id.
  const MADE_ICON = { merged: 'merge', code: 'code', draft: 'mail', email: 'mail', message: 'chat', calendar: 'calendar',
    file: 'files', record: 'list', agent: 'code', coursework: 'school', other: 'external' };
  function madeLinks(run) {
    return (run.made || []).map(m => {
      const inner = `${icon(MADE_ICON[m.kind] || 'external')}<span>${esc(m.title || m.name)}</span>`;
      return /^https?:\/\//.test(m.link || '')
        ? `<a class="goal-made" href="${esc(m.link)}" target="_blank" rel="noopener" title="${esc(m.name)}">${inner}</a>`
        : `<span class="goal-made" title="${esc(m.name)}">${inner}</span>`;
    }).join('');
  }
  function resultFold(key, run, open) {
    if (!run) return '';
    const line = run.line || (run.state === 'yes' ? 'Waiting on your yes.' : '');
    const made = madeLinks(run);
    if (!line && !made) return '';
    return `<div class="goal-result${open ? ' is-open' : ''}" data-result-fold="${key}"><div><div class="goal-result-in">${line ? `<p>${esc(line.replace(/\s*#\d+\b/g, ''))}</p>` : '<p></p>'}${run.at ? `<span>${esc(relTime(run.at))}</span>` : ''}${made ? `<div class="goal-made-list">${made}</div>` : ''}</div></div></div>`;
  }
  const STEP_WORD = { done: 'Done', skipped: 'Skipped', running: 'Running', failed: 'Failed', him: 'Waiting on you',
    ready: 'Ready', later: 'Waiting on another step' };
  const STEP_GLYPH = { failed: '<i class="g-x"></i>', him: '<i class="g-him"></i>', ready: '<i class="g-dot"></i>' };
  function whoOf(act, onHim) {
    if (onHim) return ['user', 'You'];
    if (act.kind === 'build') return ['code', 'A coding agent'];
    if (act.kind === 'reply') return ['mail', 'Someone else'];
    if (act.kind === 'goal') return ['goal', 'Its own goal'];
    return ['auto', 'Blatbot'];
  }
  // A step's controls, always shown on an open step: its one main control for its state, then Skip.
  function stepControls(goal, sid, words, st) {
    const key = pressKey(goal.id, sid);
    const p = g.pressing.get(key);
    if (p || queuedFor(goal, sid)) {
      const word = { stop: 'Stopping', skip: 'Skipping' }[(p || {}).action] || 'Starting';
      return `<button type="button" class="goal-run is-on is-step" disabled aria-label="${esc(words)}: ${word}">${spinner(word)}<span>${word}</span></button><span class="goal-slot"></span>`;
    }
    let main = '<span class="goal-slot"></span>';
    if (st.busy) main = `<button type="button" class="goal-run is-step is-stop" data-card-fire="${key}" data-action="stop" aria-label="Stop ${esc(words)}">${icon('close')}<span>Stop</span></button>`;
    else if (st.failed) main = `<button type="button" class="goal-run is-step" data-card-fire="${key}" data-action="run" aria-label="Retry ${esc(words)}">${icon('refresh')}<span>Retry</span></button>`;
    else if (st.ready && !st.reply) main = `<button type="button" class="goal-run is-step" data-card-fire="${key}" data-action="run" aria-label="Run ${esc(words)}">${icon('runs')}<span>Run</span></button>`;
    const skip = `<button type="button" class="goal-skip" data-card-fire="${key}" data-action="skip" aria-label="Skip ${esc(words)}">Skip</button>`;
    return main + skip;
  }
  function runButton(goal, sid, label) {
    const key = pressKey(goal.id, sid);
    if (starting(goal, sid)) return `<button type="button" class="goal-run is-on" disabled aria-label="${esc(label)}: starting">${spinner('Starting')}<span>Starting</span></button>`;
    return `<button type="button" class="goal-run${sid ? ' is-step' : ''}" data-card-fire="${key}" aria-label="${esc(label)}">${icon('runs')}<span>Run</span></button>`;
  }
  const field = (key, value, name) => `<form class="goal-edit" data-card-save="${key}"><input type="text" name="v" value="${esc(value)}" maxlength="${key.startsWith('title') ? 80 : 200}" aria-label="${esc(name)}" autocomplete="off" spellcheck="false"></form>`;
  // ---- What it waits on from him, answered on the card (the owner, 2026-12-21: when a goal is blocked or waiting on
  // him, the card shows what it needs as a control he can act on right there) ---------------------------------------
  // The goal's one open question is its first row (the question on one line; a click opens it whole), and under it
  // its answers as buttons and a field for his own words. A press is the console's ordinary answer to that ask
  // (POST /requests/decide, decision "answer", his words): one answer event in the gateway, carried out once by the
  // goal's own decide, exactly as his tap or typed answer on Telegram. A write held for his yes leads to its card.
  function askRows(goal, ask) {
    const key = `ask:${goal.id}`;
    const sent = g.answering.get(goal.id);
    const open = g.results.has(key);
    const q = String(ask.question || '').replace(/\s*#\d+\b/g, '');
    const busy = sent ? ' disabled' : '';
    const picks = (ask.choices || []).map((c, n) => {
      const on = sent && sent.words === c;
      return `<button type="button" class="goal-pick${on ? ' is-on' : ''}" data-card-pick="${goal.id}:${n}"${busy}>${on ? (sent.done ? icon('check') : spinner('Sending')) : ''}<span>${esc(c)}</span></button>`;
    }).join('');
    const own = sent && !(ask.choices || []).includes(sent.words);
    return `<div class="goal-line is-blocked is-ask"><span class="goal-box is-stuck" aria-hidden="true">${icon('approvals')}</span><button type="button" class="goal-line-text" title="${esc(q)}" data-card-result="${key}" aria-expanded="${open}">${esc(q)}</button></div>
      <div class="goal-result${open ? ' is-open' : ''}" data-result-fold="${key}"><div><div class="goal-result-in"><p>${esc(q)}</p></div></div></div>
      <form class="goal-answer" data-card-answer="${goal.id}" autocomplete="off">${picks}<span class="goal-answer-field${own ? ' is-on' : ''}"><input type="text" name="v" maxlength="400" aria-label="Answer" spellcheck="false"${busy}${own ? ` value="${esc(sent.words)}"` : ''}><button type="submit" aria-label="Send answer"${busy}>${own && !sent.done ? spinner('Sending') : icon('send')}</button></span></form>`;
  }
  async function answerAsk(gid, words) {
    const goal = g.data.goals.find(x => x.id === gid);
    const ask = goal && (goal.drive || {}).ask;
    const text = String(words || '').replace(/\s+/g, ' ').trim();
    if (!ask || ask.kind !== 'answer' || !text || g.answering.has(gid)) return;
    g.answering.set(gid, { words: text, rid: ask.request_id, done: false });
    renderList();
    try {
      await post('/requests/decide', { id: ask.request_id, decision: 'answer', note: text });
      g.answering.set(gid, { words: text, rid: ask.request_id, done: true });
      renderList();
      await refresh();
    } catch (error) {
      g.answering.delete(gid); renderList();
      showNotice(`Not answered: ${error.message}`, 'error', 8000);
    }
  }

  // ---- Talk to it (the owner, 2026-12-21: a message box on a goal; the reply shows on that goal) -----------------
  // The bubble in a card's header opens its conversation in place: his messages from this box and the replies to
  // them, then the box. What he types is his own message about this goal, through the console's one intake
  // (POST /owner/message with the goal), and the reply is written back to the console; console-asked is
  // console-answered. While a reply is awaited the box shows the typing mark and the page looks again every few
  // seconds.
  function talkFold(goal) {
    const id = goal.id;
    const open = g.talkOpen.has(id);
    const t = g.talk.get(id) || { messages: [], sending: [] };
    const rows = [...(t.messages || [])];
    for (const s of t.sending) if (!rows.some(r => r.who === 'you' && r.text === s.text && r.at >= s.at - 120)) rows.push({ who: 'you', text: s.text, at: s.at, state: s.state });
    rows.sort((a, b) => a.at - b.at);
    const lastHis = [...rows].reverse().find(r => r.who === 'you');
    const awaiting = lastHis && !rows.some(r => r.who === 'bot' && r.at >= lastHis.at) && lastHis.state !== 'failed';
    const msgs = rows.map(r => `<div class="goal-msg is-${r.who === 'you' ? 'his' : 'bot'}${r.state === 'failed' ? ' is-failed' : ''}"><p>${esc(String(r.text || '').replace(/\s*#\d+\b/g, ''))}</p></div>`).join('')
      + (awaiting ? `<div class="goal-msg is-bot is-typing" role="status" aria-label="Writing"><i></i><i></i><i></i></div>` : '');
    return `<div class="goal-talk${open ? ' is-open' : ''}" data-talk-fold="${id}"><div><div class="goal-talk-in">
        ${msgs ? `<div class="goal-msgs">${msgs}</div>` : ''}
        <form class="goal-say" data-card-say="${id}" autocomplete="off"><input type="text" name="v" maxlength="8000" aria-label="Message" spellcheck="true"><button type="submit" aria-label="Send">${icon('send')}</button></form>
      </div></div></div>`;
  }
  async function loadTalk(id) {
    try {
      const res = await api(`/goals/talk?goal_id=${id}`);
      const t = g.talk.get(id) || { messages: [], sending: [] };
      t.messages = res.messages || [];
      t.sending = t.sending.filter(s => !t.messages.some(r => r.who === 'you' && r.text === s.text && r.at >= s.at - 120));
      g.talk.set(id, t);
      redrawTalk(id);
    } catch (error) { showNotice(`Messages not read: ${error.message}`, 'error'); }
    watchTalk();
  }
  // The conversation is redrawn on its own, so the box keeps what he is typing and the fold keeps its place.
  function redrawTalk(id) {
    const goal = (g.data.goals || []).find(x => x.id === id);
    const host = document.querySelector(`#goal-list-card [data-talk-fold="${id}"] .goal-talk-in`);
    if (!host || !goal) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = talkFold(goal);
    const fresh = tmp.querySelector('.goal-msgs');
    const old = host.querySelector('.goal-msgs');
    if (old && fresh) old.replaceWith(fresh); else if (fresh) host.prepend(fresh); else if (old) old.remove();
    const list = host.querySelector('.goal-msgs');
    if (list) list.scrollTop = list.scrollHeight;
  }
  function watchTalk() {
    clearTimeout(g.talkTimer);
    const waiting = [...g.talkOpen].some(id => {
      const t = g.talk.get(id);
      if (!t) return false;
      const rows = [...t.messages, ...t.sending.map(s => ({ who: 'you', ...s }))];
      const lastHis = rows.filter(r => r.who === 'you').sort((a, b) => b.at - a.at)[0];
      return lastHis && lastHis.state !== 'failed' && !t.messages.some(r => r.who === 'bot' && r.at >= lastHis.at) && Date.now() / 1000 - lastHis.at < 20 * 60;
    });
    if (waiting && ctx.state.activeView === 'goals') g.talkTimer = setTimeout(() => [...g.talkOpen].forEach(loadTalk), 3000);
  }
  function toggleTalk(id, button) {
    const on = !g.talkOpen.has(id);
    if (on) g.talkOpen.add(id); else g.talkOpen.delete(id);
    button.setAttribute('aria-expanded', String(on));
    const fold = document.querySelector(`#goal-list-card [data-talk-fold="${id}"]`);
    if (fold) fold.classList.toggle('is-open', on);
    if (on) { loadTalk(id); setTimeout(() => { const input = fold && fold.querySelector('.goal-say input'); if (input) input.focus(); }, 60); }
  }
  async function say(id, form) {
    const input = form.elements.v;
    const text = String(input.value || '').trim();
    if (!text) return;
    const t = g.talk.get(id) || { messages: [], sending: [] };
    const entry = { text, at: Date.now() / 1000, state: 'waiting', cid: pressId() };
    t.sending.push(entry); g.talk.set(id, t);
    input.value = '';
    redrawTalk(id);
    try {
      const res = await post('/owner/message', { text, client_id: entry.cid, goal: id });
      if (!res || res.ok === false) throw new Error((res && res.error) || 'Not sent');
    } catch (error) {
      entry.state = 'failed'; redrawTalk(id);
      showNotice(`Not sent: ${error.message}`, 'error', 8000);
      return;
    }
    loadTalk(id);
  }

  // ---- One step, as both views draw it --------------------------------------------------------------------------
  function stepModel(goal, c, k, acts, next, ask, plan) {
    const id = goal.id;
    const sid = stepId(c, k), act = acts.get(sid) || {}, run = act.run || null, key = pressKey(id, sid);
    const busy = !c.done && ((run && run.state === 'running') || act.state === 'running');
    const local = g.notStarted.get(key);
    const shown = busy ? null : local ? { state: 'none', line: local.line, at: local.at } : run;
    const open = g.results.has(key);
    const failed = !c.done && !busy && (act.state === 'failed' || act.state === 'declined' || (run && run.state === 'failed'));
    const onHim = !c.done && !busy && (act.state === 'yes' || (run && run.state === 'yes') || (ask && ask.kind === 'answer' && k === next));
    const ready = !c.done && !busy && !failed && !onHim && !!act.ready;
    const state = c.done ? (act.skipped ? 'skipped' : 'done') : busy ? 'running' : failed ? 'failed' : onHim ? 'him' : ready ? 'ready' : 'later';
    const box = busy || starting(goal, sid)
      ? `<span class="goal-box is-running">${spinner(busy ? 'Running' : 'Starting')}</span>`
      : `<button type="button" class="goal-box st-${state}" role="checkbox" aria-checked="${!!c.done}" aria-label="${esc(plainWords(c.text))}: ${esc(STEP_WORD[state])}" title="${esc(STEP_WORD[state])}" data-card-toggle="${id}:${k}">${c.done ? icon('check') : STEP_GLYPH[state] || ''}</button>`;
    const editingIt = editing(goal, 'step', k);
    const [whoIcon, whoName] = c.done ? [] : whoOf(act, onHim);
    const who = whoIcon ? `<span class="goal-who" role="img" aria-label="${esc(whoName)}" title="${esc(whoName)}">${icon(whoIcon)}</span>` : '';
    const controls = c.done || editingIt ? '' : stepControls(goal, sid, plainWords(c.text), { busy, failed, ready, reply: act.kind === 'reply' });
    const name = editingIt ? field(`step:${id}:${k}`, c.text, 'Step')
      : `<button type="button" class="goal-line-text" title="${esc(plainWords(c.text))}" data-card-step="${id}:${k}">${esc(plainWords(c.text))}</button>`;
    const timed = !!plan.timed;
    return { c, k, sid, act, run, key, busy, shown, open, state, box, who, controls, name, editingIt, timed,
      critical: !c.done && timed && !!act.critical, after: act.after || [] };
  }
  // A step's result opened in place: its run's line and what it made, and, when the plan has real times, its early
  // and late start and finish (the critical path method's two passes) and its slack.
  function stepFold(m, where) {
    const a = m.act;
    const times = m.timed && a.earliest_start != null
      ? `<div class="gn-times"><span><b>Early</b>${esc(num(a.earliest_start))}–${esc(num(a.early_finish))} h</span><span><b>Late</b>${esc(num(a.latest_start))}–${esc(num(a.late_finish))} h</span><span><b>Slack</b>${esc(num(a.slack_hours))} h</span></div>` : '';
    if (!m.shown && !times) return '';
    const run = m.shown || {};
    const line = run.line ? `<p>${esc(String(run.line).replace(/\s*#\d+\b/g, ''))}</p>` : '<p></p>';
    const made = madeLinks(run);
    return `<div class="goal-result${m.open ? ' is-open' : ''}" data-result-fold="${m.key}" data-fold-where="${where}"><div><div class="goal-result-in">${line}${run.at ? `<span>${esc(relTime(run.at))}</span>` : ''}${made ? `<div class="goal-made-list">${made}</div>` : ''}${times}</div></div></div>`;
  }
  // A row: one line (its state mark on its lane in the gutter, its name, then fixed columns: duration and slack when
  // the plan has real times, who does it, its run's mark, its controls). What it waits on is the lanes.
  function stepRow(goal, m, timed) {
    const id = goal.id;
    const dur = timed ? `<span class="goal-slot gn-cell">${m.act.hours_set ? `<span class="gn-dur" title="Duration">${esc(hrs(m.act.hours))} h</span>` : ''}</span><span class="goal-slot gn-cell">${!m.c.done && !m.critical && m.act.slack_hours != null ? `<span class="gn-slack" role="img" aria-label="Slack ${esc(num(m.act.slack_hours))} hours" title="Slack">+${esc(hrs(m.act.slack_hours))} h</span>` : ''}</span>` : '';
    const end = m.editingIt ? `<button type="button" class="goal-del" data-card-del="${id}:${m.k}" aria-label="Remove step">${icon('trash')}</button>`
      : `<span class="goal-step-end is-cols${timed ? ' is-timed' : ''}">${dur}<span class="goal-slot">${m.who}</span><span class="goal-slot">${m.shown ? runMark(m.key, m.shown.state, m.open) : (m.timed && m.act.earliest_start != null ? runMark(m.key, 'times', m.open) : '')}</span>${m.controls || '<span class="goal-slot"></span><span class="goal-slot"></span>'}</span>`;
    return `<div class="goal-line gr-row${m.c.done ? ' is-done' : ''}${m.critical ? ' is-critical' : ''}${m.editingIt ? ' is-editing' : ''}${m.busy ? ' is-running' : ''}" data-row="${esc(m.sid)}" style="--lane:${m.lane || 0}">
        ${m.box}${m.name}${end}
      </div>${stepFold(m, 'row')}`;
  }
  // The lanes beside the rows (the way a commit graph is drawn beside a list): rows in an order that puts every step
  // after the steps it waits on; each edge from a step to one that waits on it travels down a lane of its own, the
  // first one out of a step on the step's own lane, a second one branching to a new lane; edges into a step join on
  // the lowest of their lanes. A plain chain is one straight lane.
  function laneModel(model) {
    const by = new Map(model.map(m => [m.sid, m]));
    const pos = new Map(model.map((m, n) => [m.sid, n]));
    const left = new Map(model.map(m => [m.sid, m.after.filter(d => by.has(d) && d !== m.sid).length]));
    const order = [], done = new Set();
    while (order.length < model.length) {
      const next = model.find(m => !done.has(m.sid) && left.get(m.sid) === 0) || model.find(m => !done.has(m.sid));
      done.add(next.sid); order.push(next);
      for (const m of model) if (!done.has(m.sid) && m.after.includes(next.sid)) left.set(m.sid, left.get(m.sid) - 1);
    }
    const row = new Map(order.map((m, n) => [m.sid, n]));
    const succ = new Map(model.map(m => [m.sid, []]));
    for (const m of model) for (const d of m.after) if (by.has(d) && row.get(d) < row.get(m.sid)) succ.get(d).push(m.sid);
    for (const list of succ.values()) list.sort((a, b) => row.get(a) - row.get(b) || pos.get(a) - pos.get(b));
    const slots = [];          // slot -> the edge travelling down it, or null
    const laneOf = new Map();
    const edges = [];
    const free = () => { let k = slots.indexOf(null); if (k < 0) { k = slots.length; slots.push(null); } return k; };
    for (const m of order) {
      const into = [];
      slots.forEach((e, k) => { if (e && e.to === m.sid) into.push(k); });
      const lane = into.length ? Math.min(...into) : free();
      into.forEach(k => { slots[k] = null; });
      laneOf.set(m.sid, lane);
      succ.get(m.sid).forEach((to, n) => {
        const k = n === 0 && slots[lane] === null ? lane : free();
        const e = { from: m.sid, to, lane: k };
        slots[k] = e; edges.push(e);
      });
    }
    return { order, laneOf, edges, lanes: Math.max(1, slots.length) };
  }
  const LANE = 22;
  // Drawn once the rows are laid out (and again when a fold under a row opens or the card changes width).
  function drawLanes(view) {
    const svg = view.querySelector('.gr-lanes');
    if (!svg) return;
    const lanes = JSON.parse(view.dataset.lanes || '{"edges":[]}');
    const vr = view.getBoundingClientRect();
    const laneOf = new Map(Object.entries(lanes.laneOf || {}));
    const at = new Map();
    view.querySelectorAll('.gr-row[data-row]').forEach(r => {
      const b = r.querySelector(':scope > .goal-box');
      if (!b) return;
      const q = b.getBoundingClientRect();
      at.set(r.dataset.row, { x: q.left - vr.left + q.width / 2, top: q.top - vr.top, bottom: q.bottom - vr.top });
    });
    // lane k sits at x0 + k * LANE, x0 read off any row (its mark is drawn on its own lane)
    const any = [...at.entries()][0];
    if (!any) { svg.innerHTML = ''; return; }
    const x0 = any[1].x - Number(laneOf.get(any[0]) || 0) * LANE;
    const xOf = k => x0 + Number(k) * LANE;
    const paths = [];
    for (const e of lanes.edges) {
      const p = at.get(e.from), q = at.get(e.to);
      if (!p || !q) continue;
      const a = xOf(laneOf.get(e.from)), b = xOf(e.lane), c = xOf(laneOf.get(e.to));
      const y1 = p.bottom + 2, y2 = q.top - 2, bend = Math.min(12, (y2 - y1) / 2);
      let d = `M${a} ${y1}`;
      d += a === b ? ` L${b} ${y1 + bend}` : ` C${a} ${y1 + bend / 2} ${b} ${y1 + bend / 2} ${b} ${y1 + bend}`;
      d += ` L${b} ${y2 - bend}`;
      d += b === c ? ` L${c} ${y2}` : ` C${b} ${y2 - bend / 2} ${c} ${y2 - bend / 2} ${c} ${y2}`;
      paths.push(`<path class="gr-lane${e.critical ? ' is-critical' : ''}${e.done ? ' is-done' : ''}" d="${d}"/>`);
    }
    svg.setAttribute('height', String(view.scrollHeight));
    svg.innerHTML = paths.join('');
  }
  function rowsHTML(goal, model, plan) {
    const lm = laneModel(model);
    const by = new Map(model.map(m => [m.sid, m]));
    for (const m of model) m.lane = lm.laneOf.get(m.sid);
    const edges = lm.edges.map(e => ({ ...e, critical: by.get(e.from).critical && by.get(e.to).critical, done: by.get(e.from).c.done }));
    const data = esc(JSON.stringify({ edges, laneOf: Object.fromEntries(lm.laneOf) }));
    return `<div class="goal-rows-view" data-lanes="${data}" style="--lanes:${lm.lanes}"><svg class="gr-lanes" aria-hidden="true"></svg>${lm.order.map(m => stepRow(goal, m, !!plan.timed)).join('')}</div>`;
  }
  // The network: one node per step on columns by how many steps come before it, parallel paths on rows of their own,
  // an arrow from each step it waits on; the critical path (computed by the gateway's critical path method) drawn
  // apart. Every word sits in a node. A chain draws as one row. The card's own area pans sideways when it is wider.
  const NODE = { w: 248, h: 78, gx: 36, gy: 14, pad: 6 };
  // A node is wider when its plan has real times: its second line then also holds the duration and the slack.
  const nodeW = timed => (timed ? 308 : 264);
  function layoutNet(model, w = nodeW(false)) {
    const by = new Map(model.map(m => [m.sid, m]));
    const level = new Map();
    const lvl = (sid, seen = new Set()) => {
      if (level.has(sid)) return level.get(sid);
      if (seen.has(sid)) return 0;
      seen.add(sid);
      const m = by.get(sid);
      const v = m ? Math.max(-1, ...m.after.filter(d => by.has(d)).map(d => lvl(d, seen))) + 1 : 0;
      level.set(sid, v);
      return v;
    };
    model.forEach(m => lvl(m.sid));
    const cols = new Map();
    model.forEach(m => { const c = level.get(m.sid); if (!cols.has(c)) cols.set(c, []); cols.get(c).push(m); });
    const rowOf = new Map();
    [...cols.keys()].sort((a, b) => a - b).forEach(c => {
      const used = new Set();
      for (const m of cols.get(c)) {
        const pref = m.after.map(d => rowOf.get(d)).filter(r => r != null);
        let r = pref.find(x => !used.has(x));
        if (r == null) { r = 0; while (used.has(r)) r++; }
        used.add(r); rowOf.set(m.sid, r);
      }
    });
    const pos = new Map(model.map(m => [m.sid, { x: NODE.pad + level.get(m.sid) * (w + NODE.gx), y: NODE.pad + rowOf.get(m.sid) * (NODE.h + NODE.gy) }]));
    const width = NODE.pad * 2 + (Math.max(0, ...level.values()) + 1) * (w + NODE.gx) - NODE.gx;
    const height = NODE.pad * 2 + (Math.max(0, ...rowOf.values()) + 1) * (NODE.h + NODE.gy) - NODE.gy;
    return { pos, width, height, w };
  }
  // ---- He shapes the network (2026-12-21): what a step waits on, its duration, a new step with its predecessors ----
  // Every change is a named control in a fold that opens under the network: the steps it waits on as chips, each with
  // its remove button; the other steps as buttons to make it wait on them; its duration as a number. The arrow from a
  // step opens the same fold with that dependency marked; dragging from a node's right edge onto another node is a
  // second way to add one. Each change is one POST /goals/update with the whole plan; a loop is refused there.
  function shapeFold(goal, m, model) {
    const key = `${goal.id}:${m.sid}`;
    const open = g.shaping === key;
    const others = model.filter(x => x.sid !== m.sid);
    const waits = m.after.map(d => { const p = model.find(x => x.sid === d); return `<span class="gn-chip${g.shapeEdge === `${goal.id}:${d}>${m.sid}` ? ' is-picked' : ''}"><span>${esc(plainWords(p ? p.c.text : d))}</span><button type="button" data-unlink="${goal.id}:${esc(d)}>${esc(m.sid)}" aria-label="Stop waiting on ${esc(plainWords(p ? p.c.text : d))}">${icon('close')}</button></span>`; }).join('');
    const can = others.filter(x => !m.after.includes(x.sid)).map(x => `<button type="button" class="gn-add-wait" data-link="${goal.id}:${esc(x.sid)}>${esc(m.sid)}">${icon('plus')}<span>${esc(plainWords(x.c.text))}</span></button>`).join('');
    const hours = m.act.hours_set ? +Number(m.act.hours).toFixed(2) : '';
    return `<div class="goal-result gn-shape-fold${open ? ' is-open' : ''}" data-shape-fold="${key}"><div><div class="gn-shape-in">
        <form class="gn-shape-row" data-name-form="${key}"><b>Step</b><input type="text" name="v" class="gn-name-in" value="${esc(m.c.text)}" maxlength="200" aria-label="Step name" autocomplete="off" spellcheck="false"><button type="submit" class="gn-save">Save</button></form>
        <div class="gn-shape-row"><b>Waits on</b><span class="gn-chips">${waits || '<span class="gn-none">–</span>'}</span></div>
        <div class="gn-shape-row"><b>Wait on</b><span class="gn-chips">${can || '<span class="gn-none">–</span>'}</span></div>
        <form class="gn-shape-row" data-hours-form="${key}"><b>Duration</b><span class="gn-hours"><input type="number" name="v" min="0" max="1440" step="0.25" value="${esc(hours)}" aria-label="Duration in hours"><span>h</span><button type="submit" class="gn-save">Save</button></span></form>
      </div></div></div>`;
  }
  function planOf(goal) {
    return ((((goal.project || {}).plan || {}).activities) || []).map(a => ({ id: a.id, text: a.text, done: !!a.done,
      state: a.done ? 'done' : (['running', 'yes', 'waiting', 'failed', 'declined'].includes(a.state) ? a.state : 'todo'),
      after: [...(a.after || [])], kind: a.kind === 'step' ? 'read' : a.kind, hours: a.hours, ...(a.skipped ? { skipped: true } : {}),
      ...(a.request_id ? { request_id: a.request_id } : {}) }));
  }
  async function shapePlan(gid, edit) {
    const goal = g.data.goals.find(x => x.id === gid);
    if (!goal) return;
    const plan = planOf(goal);
    edit(plan);
    try {
      const fresh = await post('/goals/update', { id: gid, changes: { checklist: plan } });
      g.data.goals = g.data.goals.map(x => (x.id === gid ? { ...x, ...fresh } : x));
      await refresh();
    } catch (error) { showNotice(`Not changed: ${error.message}`, 'error', 8000); renderList(); }
  }
  const linkStep = (gid, from, to) => shapePlan(gid, plan => { const a = plan.find(x => x.id === to); if (a && !a.after.includes(from)) a.after.push(from); });
  const unlinkStep = (gid, from, to) => shapePlan(gid, plan => { const a = plan.find(x => x.id === to); if (a) a.after = a.after.filter(d => d !== from); });
  function toggleShape(key, edge) {
    g.shaping = g.shaping === key && !edge ? '' : key;
    g.shapeEdge = edge || '';
    // folds open and close in place (animated); the picked arrow and chip are marked without drawing the card again
    document.querySelectorAll('#goal-list-card [data-shape-fold]').forEach(f => f.classList.toggle('is-open', f.dataset.shapeFold === g.shaping));
    document.querySelectorAll('#goal-list-card [data-shape-open]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.shapeOpen === g.shaping)));
    document.querySelectorAll('#goal-list-card .gn-edge').forEach(p => p.classList.remove('is-picked'));
    document.querySelectorAll('#goal-list-card .gn-chip').forEach(c => c.classList.remove('is-picked'));
    if (edge) {
      const hit = document.querySelector(`#goal-list-card [data-edge="${CSS.escape(edge)}"]`);
      if (hit && hit.previousElementSibling) hit.previousElementSibling.classList.add('is-picked');
      const chip = document.querySelector(`#goal-list-card [data-unlink="${CSS.escape(edge)}"]`);
      if (chip) chip.closest('.gn-chip').classList.add('is-picked');
    }
  }

  function networkHTML(goal, model, plan) {
    if (!model.length) return '';
    const { pos, width, height, w } = layoutNet(model, nodeW(!!plan.timed));
    const by = new Map(model.map(m => [m.sid, m]));
    const edges = [];
    for (const m of model) {
      for (const d of m.after) {
        const a = pos.get(d), b = pos.get(m.sid);
        if (!a || !b) continue;
        const x1 = a.x + w, y1 = a.y + NODE.h / 2, x2 = b.x - 2, y2 = b.y + NODE.h / 2, mid = (x1 + x2) / 2;
        const crit = by.get(d) && by.get(d).critical && m.critical;
        const done = by.get(d) && by.get(d).c.done;
        const picked = g.shapeEdge === `${goal.id}:${d}>${m.sid}`;
        edges.push(`<path class="gn-edge${crit ? ' is-critical' : ''}${done ? ' is-done' : ''}${picked ? ' is-picked' : ''}" d="M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}" marker-end="url(#gn-arrow${crit ? '-crit' : ''})"/><path class="gn-hit" data-edge="${goal.id}:${esc(d)}>${esc(m.sid)}" d="M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"><title>${esc(plainWords((by.get(d) || {}).c ? by.get(d).c.text : ''))} before ${esc(plainWords(m.c.text))}</title></path>`);
      }
    }
    const nodes = model.map(m => {
      const p = pos.get(m.sid);
      const dur = m.act.hours_set ? `<button type="button" class="gn-dur" data-shape-open="${goal.id}:${esc(m.sid)}" aria-label="Duration ${esc(num(m.act.hours))} hours" title="Duration">${esc(hrs(m.act.hours))} h</button>` : '';
      const shape = `<button type="button" class="gn-shape" data-shape-open="${goal.id}:${esc(m.sid)}" aria-label="Change ${esc(plainWords(m.c.text))}: what it waits on, its duration" aria-expanded="${g.shaping === `${goal.id}:${m.sid}`}" title="Change">${icon('edit')}</button>`;
      const link = `<span class="gn-link" data-link-from="${goal.id}:${esc(m.sid)}" role="button" tabindex="-1" aria-label="Drag to the step this one waits on" title="Drag to a step it waits on"></span>`;
      const slack = m.timed && !m.c.done && !m.critical && m.act.slack_hours != null ? `<span class="gn-slack" role="img" aria-label="Slack ${esc(num(m.act.slack_hours))} hours" title="Slack">+${esc(hrs(m.act.slack_hours))} h</span>` : '';
      // the name opens the node: its whole name (to rename it), what it waits on and its duration
      const netName = m.editingIt ? m.name : `<button type="button" class="goal-line-text" title="${esc(plainWords(m.c.text))}" data-shape-open="${goal.id}:${esc(m.sid)}" aria-expanded="${g.shaping === `${goal.id}:${m.sid}`}">${esc(plainWords(m.c.text))}</button>`;
      const mark = m.shown ? runMark(m.key, m.shown.state, m.open) : (m.timed && m.act.earliest_start != null ? runMark(m.key, 'times', m.open) : '<span class="goal-slot"></span>');
      return `<div class="gn-node st-${m.state}${m.critical ? ' is-critical' : ''}${m.busy ? ' is-running' : ''}" style="left:${p.x}px;top:${p.y}px;width:${w}px;height:${NODE.h}px" data-node="${esc(m.sid)}">
          <div class="gn-top">${m.box}${netName}</div>${link}
          <div class="gn-bot${m.timed ? ' is-timed' : ''}">${m.timed ? `<span class="gn-cell">${dur}</span>` : ''}<span class="goal-slot">${m.who}</span>${m.timed ? `<span class="gn-cell">${slack}</span>` : ''}${mark}${shape}<span class="gn-ctl">${m.controls}</span></div>
        </div>`;
    }).join('');
    const svg = `<svg class="gn-edges" width="${width}" height="${height}" aria-hidden="true"><defs>
        <marker id="gn-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>
        <marker id="gn-arrow-crit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>
      </defs>${edges.join('')}</svg>`;
    const folds = model.map(m => stepFold(m, 'net')).join('') + model.map(m => shapeFold(goal, m, model)).join('');
    const first = model.find(m => ['running', 'ready', 'him', 'failed'].includes(m.state)) || model.find(m => !m.c.done);
    const at = first ? pos.get(first.sid).x : 0;
    return `<div class="gn-pan" data-pan-goal="${goal.id}" data-first="${at}" data-col="${w + NODE.gx}" data-net="${width}"><button type="button" class="gn-pan-btn is-left" data-pan="${goal.id}:-1" aria-label="Earlier steps" title="Earlier steps">${icon('chev')}</button><div class="goal-net-scroll" tabindex="0" aria-label="Steps"><div class="goal-net" style="width:${width}px;height:${height}px">${svg}${nodes}</div></div><button type="button" class="gn-pan-btn is-right" data-pan="${goal.id}:1" aria-label="Later steps" title="Later steps">${icon('chev')}</button></div><div class="goal-net-folds">${folds}</div>`;
  }

  // The goal's computed finish (the critical path method's length of what is left), only when its plan has real times.
  function finishMark(goal) {
    const plan = (goal.project || {}).plan || {};
    if (!plan.timed || plan.finish_hours == null) return '';
    return `<span class="goal-finish" role="img" aria-label="Finishes in ${esc(num(plan.finish_hours))} hours" title="Finish">${icon('timers')}<span>${esc(num(plan.finish_hours))} h</span></span>`;
  }
  const VIEW_KEY = 'blatbot.goals.view';
  function savedViews() { try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
  function viewOf(goal, model) {
    const own = savedViews()[goal.id];
    if (own === 'net' || own === 'rows') return own;
    if (!model.length) return 'rows';
    // the drawing only when the whole network fits the card without panning (its padding is 18 + 8)
    return layoutNet(model, nodeW(!!((goal.project || {}).plan || {}).timed)).width + 26 <= (g.cardW || 0) ? 'net' : 'rows';
  }
  function setView(id) {
    const goal = (g.data.goals || []).find(x => x.id === id);
    const card = document.querySelector(`#goal-list-card .goal-card [data-card-view="${id}"]`);
    const now = card && card.getAttribute('aria-pressed') === 'true' ? 'net' : 'rows';
    const views = savedViews();
    views[id] = now === 'net' ? 'rows' : 'net';
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(views)); } catch { /* this page still switches */ }
    g.viewOverride = { ...(g.viewOverride || {}), [id]: views[id] };
    if (goal) renderList();
  }
  // After the cards are drawn: each drawing panned to its earliest open step (or where he left it), its edges faded
  // and its pan buttons shown only where there is more; each list's lanes drawn beside its rows.
  // After the cards are drawn: a drawing wider than its card shows whole columns only (its view is cut to a whole
  // number of columns and snaps to them, so a node is never half shown), opened on the earliest open step (or where
  // he left it), with a fade and a named button at each edge that has more beyond it; each list's lanes drawn.
  function afterDraw(host) {
    host.querySelectorAll('.gn-pan').forEach(pan => {
      const sc = pan.querySelector('.goal-net-scroll');
      const id = Number(pan.dataset.panGoal);
      const col = Number(pan.dataset.col), net = Number(pan.dataset.net);
      const inner = pan.clientWidth - 16;
      const whole = net <= pan.clientWidth - 26;
      pan.classList.toggle('is-whole', whole);
      let cols = 1;
      if (!whole) {
        const room = inner - 2 * 32;
        cols = Math.max(1, Math.floor((room - 2 * NODE.pad + NODE.gx) / col));
        sc.style.width = `${cols * col - NODE.gx + 2 * NODE.pad}px`;
      } else sc.style.width = '';
      pan.dataset.cols = String(cols);
      const kept = g.pan.get(id);
      const max = Math.max(0, net - sc.clientWidth);
      const first = Math.round((Number(pan.dataset.first || NODE.pad) - NODE.pad) / col) * col;
      sc.scrollLeft = Math.min(max, kept != null ? kept : first);
      const edges = () => {
        const left = sc.scrollLeft > 2, right = sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2;
        pan.classList.toggle('has-left', left);
        pan.classList.toggle('has-right', right);
      };
      if (!pan.dataset.watched) {
        pan.dataset.watched = '1';
        sc.addEventListener('scroll', () => { g.pan.set(id, sc.scrollLeft); edges(); }, { passive: true });
      }
      edges();
    });
    host.querySelectorAll('.goal-rows-view').forEach(view => {
      drawLanes(view);
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => drawLanes(view)); ro.observe(view); }
    });
  }
  function panBy(id, dir) {
    const pan = document.querySelector(`#goal-list-card [data-pan-goal="${id}"]`);
    const sc = pan && pan.querySelector('.goal-net-scroll');
    if (sc) sc.scrollBy({ left: dir * Number(pan.dataset.cols || 1) * Number(pan.dataset.col), behavior: 'smooth' });
  }
  function goalCard(goal, open) {
    const id = goal.id;
    const steps = goal.checklist || [];
    const next = steps.findIndex(c => !c.done);
    const ask = (goal.drive || {}).ask;
    const blocked = ask && ask.kind === 'answer' ? askRows(goal, ask)
      : ask && ask.kind === 'yes' && !(goal.drive && goal.drive.held && g.pending.some(r => Number(r.id) === Number(goal.drive.held.request_id) && r.card)) ? `<div class="goal-line is-blocked is-yes"><span class="goal-box is-stuck" aria-hidden="true">${icon('approvals')}</span><span class="goal-line-text">Your yes</span><a class="goal-act" href="/console/approvals" data-route="approvals">Review</a></div>`
      : goal.status === 'blocked' && goal.blocker ? `<div class="goal-line is-blocked"><span class="goal-box is-stuck" aria-hidden="true">${icon('stuck')}</span><span class="goal-line-text" title="${esc(plainWords(goal.blocker))}">${esc(plainWords(stepLead(goal.blocker)))}</span><button type="button" class="goal-act" data-card-set="${id}:active">Unblock</button></div>` : '';
    const acts = new Map((((goal.project || {}).plan || {}).activities || []).map(a => [a.id, a]));
    // A step is a live thing (the owner, 2026-12-21): at rest its state, who does it, its newest run's outcome and its
    // controls, all marks and named buttons. Ready: Run. Running: Stop. Failed: Retry. Any open step: Skip. Its box
    // still ticks or unticks it. The steps are a network, not a line (the owner, 2026-12-21: "it's not just a casual
    // straight line"): drawn as activities on nodes, left to right, an arrow from each step it waits on; in a narrow
    // card each row shows the steps it waits on as marks.
    const plan = (goal.project || {}).plan || {};
    const model = steps.map((c, k) => stepModel(goal, c, k, acts, next, ask, plan));
    const view = viewOf(goal, model);
    const body = view === 'net' ? `<div class="goal-net-view">${networkHTML(goal, model, plan)}</div>` : rowsHTML(goal, model, plan);
    const adding = editing(goal, 'add');
    const picks = g.addAfter.get(id) || new Set();
    const addAfter = adding ? `<div class="gn-add-after"><b>Waits on</b><span class="gn-chips">${model.map(m => `<button type="button" class="gn-add-wait${picks.has(m.sid) ? ' is-on' : ''}" data-add-after="${id}:${esc(m.sid)}" aria-pressed="${picks.has(m.sid)}">${icon(picks.has(m.sid) ? 'check' : 'plus')}<span>${esc(plainWords(m.c.text))}</span></button>`).join('')}</span><button type="button" class="gn-save" data-add-save="${id}">Add</button></div>` : '';
    const add = `<div class="goal-line is-add${adding ? ' is-editing' : ''}"><button type="button" class="goal-box is-plus" data-card-add="${id}" aria-label="Add a step" aria-expanded="${adding}">${icon('plus')}</button>${adding ? field(`add:${id}`, '', 'New step') : ''}</div>${addAfter}`;
    const choosing = editing(goal, 'status');
    const choices = `<div class="goal-statuses${choosing ? ' is-open' : ''}"><div><div class="goal-status-row">${CHOOSABLE.map(st => `<button type="button" class="goal-choice${goal.status === st ? ' is-on' : ''}" data-card-set="${id}:${st}" aria-pressed="${goal.status === st}"${choosing ? '' : ' tabindex="-1"'}>${stamp(st)}</button>`).join('')}</div></div></div>`;
    const s = STATUS[goal.status] || STATUS.proposed;
    const statusBtn = `<button type="button" class="goal-status-btn${goal.status === 'active' ? ' is-quiet' : ''}" data-card-status="${id}" aria-expanded="${choosing}" aria-label="Status: ${esc(s.word)}">${stamp(goal.status)}</button>`;
    const title = editing(goal, 'title') ? field(`title:${id}`, goal.title, 'Goal') : `<button type="button" class="goal-title" title="${esc(goal.title)}" data-card-title="${id}">${esc(goal.title)}</button>`;
    // The goal's own work: Run while nothing of it is open; its running mark while something is; the newest
    // finished run's outcome as a mark that opens its line under the header.
    const drive = goal.drive || {};
    const headKey = pressKey(id, '');
    const local = g.notStarted.get(headKey);
    const last = drive.running ? null : local ? { state: 'none', line: local.line, at: local.at } : drive.last;
    const headOpen = g.results.has(headKey);
    // While its work runs: Stop in place of Run, and under the header one line of what it is doing now (the step it
    // works on, then its latest step), redrawn as the page looks again.
    const stopping = g.pressing.get(headKey);
    const work = drive.running && !starting(goal, '')
      ? `<button type="button" class="goal-run is-stop" data-card-fire="${headKey}" data-action="stop" aria-label="Stop work on ${esc(goal.title)}">${icon('close')}<span>Stop</span></button>`
      : stopping && stopping.action === 'stop' ? `<button type="button" class="goal-run is-on" disabled aria-label="Stopping">${spinner('Stopping')}<span>Stopping</span></button>`
      : runButton(goal, '', `Run ${goal.title}`);
    const doing = drive.running && drive.doing ? [drive.doing.step && plainWords(drive.doing.step), drive.doing.now].filter(Boolean).join(' · ') : '';
    const live = drive.running ? `<div class="goal-live" role="status">${spinner('Running')}<span class="goal-live-text" title="${esc(doing)}">${esc(doing || 'Working')}</span>${drive.doing && drive.doing.since ? `<span class="goal-live-when">${esc(relTime(drive.doing.since))}</span>` : ''}</div>` : '';
    // A write its run holds for his yes: the same card as on Approvals, on the goal's card (Approve / Reject go to the
    // one decide, once, exactly as there).
    const heldReq = drive.held ? g.pending.find(r => Number(r.id) === Number(drive.held.request_id)) : null;
    const cards = ctx.approvalCards && ctx.approvalCards();
    const heldCard = heldReq && heldReq.card && cards ? `<div class="goal-held acard-list">${cards.html(heldReq, 0)}</div>` : '';
    const headMark = last ? runMark(headKey, last.state, headOpen) : '';
    const viewBtn = model.length > 1 ? `<button type="button" class="goal-view-btn" data-card-view="${id}" aria-pressed="${view === 'net'}" aria-label="${view === 'net' ? 'Show as rows' : 'Show as network'}" title="${view === 'net' ? 'Rows' : 'Network'}">${icon(view === 'net' ? 'list' : 'graph')}</button>` : '';
    const talkBtn = `<button type="button" class="goal-talk-btn" data-card-talk="${id}" aria-expanded="${g.talkOpen.has(id)}" aria-label="Messages">${icon('bubble')}</button>`;
    return `<section class="card goal-card${open === id ? ' is-open' : ''}" aria-label="${esc(goal.title)}">
        <header class="title-bar"><span class="tb-icon tone-running">${goalIcon()}</span><h2>${title}</h2><span class="goal-card-meta">${statusBtn}${finishMark(goal)}${meter(goal)}</span><span class="goal-work">${headMark}${viewBtn}${talkBtn}${work}</span><button type="button" class="goal-more" data-goal-open="${id}" aria-expanded="${open === id}" aria-label="Details">${icon('chev')}</button></header>
        ${live}${heldCard}
        ${last ? resultFold(headKey, last, headOpen) : ''}
        ${talkFold(goal)}
        ${choices}
        <div class="goal-lines">${blocked}${body}${add}</div>
      </section>`;
  }
  function restBand(status, word, mark, goals, open) {
    if (!goals.length) return '';
    const isOpen = g.folds.has(status) || goals.some(x => x.id === open);
    return `<section class="card goal-rest${isOpen ? ' is-open' : ''}">
        <header class="title-bar" role="button" tabindex="0" data-goal-fold="${status}" aria-expanded="${isOpen}"><span class="tb-icon">${icon(mark)}</span><h2>${esc(word)}</h2><span class="goal-fold-mark" aria-hidden="true">${icon('chev')}</span></header>
        <div class="goal-rest-body"><div>${goals.map(goal => `<div class="prep-row goal-rest-row${open === goal.id ? ' is-open' : ''}" role="button" tabindex="0" data-goal-open="${goal.id}" aria-label="${esc(goal.title)}">
          <span class="prep-mark"><span class="prep-logo" aria-hidden="true">${icon(originIcon(goal.set_by))}</span></span>
          <span class="prep-name">${esc(goal.title)}</span>
          <span class="goal-cell-meter">${meter(goal)}</span>
        </div>`).join('')}</div></div>
      </section>`;
  }
  function renderList() {
    const host = document.getElementById('goal-list-card');
    if (!host || !g.data) return;
    // A name or a step being typed is never drawn over by a refresh (the page looks again while work runs).
    if (g.card && g.card.kind !== 'status' && host.querySelector('.goal-edit input') === document.activeElement) return;
    const typing = host.querySelector('.goal-answer input, .goal-say input');
    if (typing && document.activeElement && document.activeElement.matches('.goal-answer input, .goal-say input') && document.activeElement.value) return;
    const open = g.panel;
    const all = g.data.goals || [];
    // In the order they were set, so a card never changes place because something on it was changed.
    const live = all.filter(goal => LIVE.has(goal.status)).sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0) || a.id - b.id);
    const known = new Set([...LIVE, ...REST.map(r => r[0])]);
    const card = host.querySelector('.goal-card');
    g.cardW = card ? card.clientWidth : host.clientWidth;
    host.innerHTML = live.map(goal => goalCard(goal, open)).join('')
      + REST.map(([status, word, mark]) => restBand(status, word, mark, all.filter(goal => goal.status === status || (status === 'dropped' && !known.has(goal.status))), open)).join('');
    afterDraw(host);
  }
  const goalIcon = () => icon('goal');

  // ---- Heartbeat settings, changed in place ---------------------------------------------------------
  function settingText(name, value) {
    if (typeof value === 'boolean') return value ? 'On' : 'Off';
    return `${num(value)}${SETTING_UNITS[name] ? ` ${SETTING_UNITS[name]}` : ''}`;
  }
  function renderSettings() {
    const card = document.getElementById('goal-settings-card');
    if (!card || !g.data) return;
    const s = g.data.settings || {};
    const beat = g.data.heartbeat || {};
    card.innerHTML = `<header class="title-bar"><span class="tb-icon">${icon('settings')}</span><h2>Heartbeat</h2><span class="goal-beat">${esc(beat.last_at ? relTime(beat.last_at) : '–')}</span></header>
      <div class="prep-set-list">${SETTING_ORDER.map(name => {
        const value = s[name];
        const control = typeof value === 'boolean'
          ? `<button type="button" class="prep-switch${value ? ' is-on' : ''}" role="switch" aria-checked="${!!value}" aria-label="${esc(SETTING_NAMES[name])}" data-goal-switch="${name}"${g.busy.has(name) ? ' disabled' : ''}><i></i><span>${settingText(name, value)}</span></button>`
          : g.editing === `set:${name}`
            ? `<form class="prep-edit" data-goal-save="set:${name}"><input type="number" name="v" value="${esc(value)}" min="0" step="1" aria-label="${esc(SETTING_NAMES[name])}" required>${SETTING_UNITS[name] ? `<span class="prep-unit">${SETTING_UNITS[name]}</span>` : ''}</form>`
            : `<button type="button" class="prep-value" data-goal-edit="set:${name}" aria-label="${esc(SETTING_NAMES[name])}: ${esc(settingText(name, value))}">${esc(settingText(name, value))}</button>`;
        return `<div class="prep-set"><span class="prep-set-name">${esc(SETTING_NAMES[name])}</span><div class="prep-set-value">${control}</div></div>`;
      }).join('')}</div>`;
    focusEditor(card);
  }
  function focusEditor(root) {
    const input = root.querySelector('.prep-edit input');
    if (input) { input.focus(); if (input.select) input.select(); }
  }
  async function saveSetting(name, value) {
    g.busy.add(name); g.editing = ''; renderSettings();
    try { g.data.settings = await post('/goals/settings', { [name]: value }); }
    catch (error) { showNotice(`${SETTING_NAMES[name]} not saved: ${error.message}`, 'error', 8000); }
    finally { g.busy.delete(name); renderSettings(); }
  }

  // ---- The side panel: pushes the page over, never floats -----------------------------------------------
  const parts = () => ({ layout: document.getElementById('goal-layout'), side: document.getElementById('goal-side'), body: document.getElementById('goal-side-body') });
  function openPanel(id) {
    g.panel = id; g.editing = ''; g.choosing = false;
    const { layout, side } = parts();
    renderPanel();
    layout.classList.add('is-open'); side.setAttribute('aria-hidden', 'false');
    if (matchMedia('(max-width: 1100px)').matches) document.getElementById('goals').scrollIntoView({ block: 'start' });
    renderList();
    refitAfterPush();
  }
  // The panel pushes the cards narrower over its animation: once it settles, the cards are drawn again so every name
  // is fitted to its new width on a whole word.
  function refitAfterPush() { clearTimeout(g.refit); g.refit = setTimeout(() => renderList(), 380); }
  function closePanel() {
    const { layout, side } = parts();
    g.panel = null; g.editing = ''; g.choosing = false;
    layout.classList.remove('is-open'); side.setAttribute('aria-hidden', 'true');
    renderList();
    refitAfterPush();
  }
  const kv = (name, inner) => `<div class="goal-kv"><span>${esc(name)}</span><div>${inner}</div></div>`;
  function editable(key, shown, input) {
    if (g.editing === key) return `<form class="prep-edit" data-goal-save="${key}">${input}</form>`;
    return `<button type="button" class="prep-value" data-goal-edit="${key}">${esc(shown)}</button>`;
  }
  function spark(events, metric) {
    const pts = events.filter(e => e.value != null && e.kind === 'progress').map(e => [Number(e.created_at), Number(e.value)]).reverse();
    if (pts.length < 2) return '';
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]).concat(metric.target != null ? [Number(metric.target)] : []);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const X = x => 4 + ((x - x0) / ((x1 - x0) || 1)) * 352, Y = y => 56 - ((y - y0) / ((y1 - y0) || 1)) * 48;
    const line = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' ');
    const target = metric.target != null ? `<line class="goal-target" x1="4" x2="356" y1="${Y(Number(metric.target)).toFixed(1)}" y2="${Y(Number(metric.target)).toFixed(1)}"/>` : '';
    return `<svg class="goal-spark" viewBox="0 0 360 60" role="img" aria-label="${esc(metric.name || 'History')}">${target}<path d="${line}"/></svg>`;
  }
  function panelHTML(goal) {
    const m = goal.metric || {};
    const statusControl = g.choosing
      ? `<div class="goal-choices">${CHOOSABLE.map(s => `<button type="button" class="goal-choice${s === goal.status ? ' is-on' : ''}" data-goal-status="${s}">${stamp(s)}</button>`).join('')}</div>`
      : `<button type="button" class="goal-status-btn" data-goal-choose aria-label="Status: ${esc((STATUS[goal.status] || {}).word || goal.status)}">${stamp(goal.status)}</button>`;
    const target = editable('target', m.target == null ? '–' : `${num(m.target)}${m.unit ? ` ${m.unit}` : ''}`,
      `<input type="number" name="v" value="${esc(m.target ?? '')}" step="any" aria-label="Target">`);
    const dueEdit = editable('due', due(goal.due_at), `<input type="date" name="v" value="${goal.due_at ? new Date(goal.due_at * 1000).toISOString().slice(0, 10) : ''}" aria-label="Due">`);
    const cadence = editable('cadence', `${num(goal.cadence_s / 3600)} h`, `<input type="number" name="v" value="${esc(+(goal.cadence_s / 3600).toFixed(2))}" min="0.25" max="168" step="0.25" aria-label="Cadence"><span class="prep-unit">h</span>`);
    const checklist = (goal.checklist || []).map((c, k) => `<button type="button" class="goal-check${c.done ? ' is-done' : ''}" data-goal-item="${k}" aria-pressed="${!!c.done}"><span class="goal-box" aria-hidden="true">${c.done ? icon('check') : ''}</span><span>${esc(c.text)}</span></button>`).join('');
    const events = (goal.events || []).map(e => `<div class="goal-event"><span class="prep-logo" aria-hidden="true">${icon(EVENT_ICON[e.kind] || 'list')}</span><span class="goal-event-text">${esc(e.text || e.kind)}</span><span class="prep-cell end">${esc(ago(e.created_at))}</span></div>`).join('');
    const inShell = document.body.dataset.side === 'main';
    const links = (goal.links || []).map(l => {
      const label = `#${l.request_id}${l.role ? ` ${esc(l.role)}` : ''}`;
      const target = l.role === 'check' ? 'proactive' : 'approvals';
      return inShell && target === 'proactive' ? `<span class="tag goal-link">${label}</span>` : `<a class="tag goal-link" href="/console/${target}" data-route="${target}">${label}</a>`;
    }).join('');
    return `<header class="prep-side-head"><span class="prep-logo" aria-hidden="true">${goalIcon()}</span><div><h2>${esc(goal.title)}</h2><span class="prep-sub">${esc(goal.kind)}</span></div><button type="button" class="prep-close" data-goal-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>
      <div class="prep-side-scroll">
        <blockquote class="prep-quote">${esc(goal.outcome)}</blockquote>
        <section class="prep-block">
          ${kv('Status', statusControl)}
          ${goal.blocker ? kv('Blocker', `<b class="goal-blocker">${esc(goal.blocker)}</b>`) : ''}
          ${kv('Metric', `<b>${esc(m.name || '–')}</b>`)}
          ${kv('Now', `<b>${esc(m.current == null ? '–' : `${num(m.current)}${m.unit ? ` ${m.unit}` : ''}`)}</b>`)}
          ${kv('Target', target)}
          ${kv('Due', dueEdit)}
          ${kv('Cadence', cadence)}
          ${kv('Check', `<b>${esc(goal.check || '–')}</b>`)}
          ${kv('Next check', `<b>${esc(goal.next_check_at ? formatTime(goal.next_check_at) : '–')}</b>`)}
        </section>
        ${spark(goal.events || [], m) ? `<section class="prep-block"><h3>History</h3>${spark(goal.events || [], m)}</section>` : ''}
        <section class="prep-block"><h3>Checklist</h3><div class="goal-checklist">${checklist || '<span class="prep-plain">–</span>'}</div></section>
        ${links ? `<section class="prep-block"><h3>Asks and runs</h3><div class="prep-tools">${links}</div></section>` : ''}
        <section class="prep-block"><h3>Log</h3><div class="goal-events">${events || '<span class="prep-plain">–</span>'}</div></section>
        ${(goal.notes || []).length ? `<details class="prep-notes"><summary>Notes</summary>${goal.notes.map(n => `<p class="prep-plain">${esc(n.text)}</p>`).join('')}</details>` : ''}
      </div>`;
  }
  function renderPanel() {
    const { body } = parts();
    if (!body || !g.data || g.panel == null) return;
    const goal = g.data.goals.find(x => x.id === g.panel);
    body.innerHTML = goal ? panelHTML(goal) : '';
    focusEditor(body);
  }
  // ---- A card's controls ---------------------------------------------------------------------------------
  function setCard(card) {
    g.card = card; renderList();
    const input = document.querySelector('#goal-list-card .goal-edit input');
    if (input) {
      input.focus();
      // A name is replaced whole; a step is usually touched up, so its field opens with the caret at its end.
      if (card && card.kind === 'title') input.select();
      else input.setSelectionRange(input.value.length, input.value.length);
    }
  }
  function saveSteps(id, list) {
    g.data.goals = g.data.goals.map(x => (x.id === id ? { ...x, checklist: list } : x));   // shown at once
    renderList();
    return change(id, { checklist: list });
  }
  function saveCardField(key, raw) {
    const [kind, idText, kText] = String(key).split(':');
    const id = Number(idText), k = Number(kText);
    const value = String(raw || '').replace(/\s+/g, ' ').trim();
    const goal = g.data.goals.find(x => x.id === id);
    g.card = null;
    if (!goal) { renderList(); return; }
    const list = (goal.checklist || []).map(c => ({ ...c }));
    if (kind === 'title') { if (value && value !== goal.title) change(id, { title: value }); else renderList(); return; }
    if (kind === 'add') {
      if (!value) { renderList(); return; }
      const picks = [...(g.addAfter.get(id) || [])];
      g.addAfter.delete(id);
      if (!goal.checklist.some(c => c.id) && !picks.length) { saveSteps(id, [...list, { text: value, done: false }]); return; }
      // a step with the steps it waits on: the goal's plan as a network, the new step on it
      shapePlan(id, plan => { const n = 1 + plan.length; let nid = `n${n}`; while (plan.some(a => a.id === nid)) nid += 'x'; plan.push({ id: nid, text: value, done: false, state: 'todo', after: picks, kind: 'read', hours: 1 }); });
      return;
    }
    if (kind === 'step') {
      if (!value) { saveSteps(id, list.filter((_, n) => n !== k)); return; }
      if (value !== list[k].text) { list[k].text = value; saveSteps(id, list); return; }
    }
    renderList();
  }

  // A press: shown as starting at once, then one POST; the gateway carries it out from its inbox.
  function pressId() {
    const b = new Uint8Array(12);
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  }
  async function fire(key, action = 'run') {
    const [idText, sid = ''] = String(key).split(':');
    const id = Number(idText);
    const goal = g.data.goals.find(x => x.id === id);
    if (!goal || starting(goal, sid)) return;
    const k = (goal.checklist || []).findIndex((c, n) => stepId(c, n) === sid);
    const text = sid && k >= 0 ? goal.checklist[k].text : '';
    const press = pressId();
    g.pressing.set(key, { press, action, before: ((goal.drive || {}).press || {}).at || 0, since: Date.now() });
    g.notStarted.delete(key); g.results.delete(key);
    renderList();
    try { await post('/goals/fire', { goal_id: id, step: sid, text, press, action }); }
    catch (error) { g.pressing.delete(key); renderList(); showNotice(`Not started: ${error.message}`, 'error', 8000); return; }
    await refresh();
  }
  // What became of each press: still in the inbox (starting), or its line in the goal's log (started, or why not).
  function settlePresses() {
    for (const [key, p] of g.pressing) {
      const goal = (g.data.goals || []).find(x => x.id === Number(key.split(':')[0]));
      if (!goal) { g.pressing.delete(key); continue; }
      const drive = goal.drive || {};
      if ((drive.queued || []).some(q => q.press === p.press)) continue;
      const done = drive.press && drive.press.at !== p.before ? drive.press : null;
      if (done) {
        g.pressing.delete(key);
        if (!done.started) g.notStarted.set(key, { line: done.line, at: done.at });
      } else if (Date.now() - p.since > 10 * 60 * 1000) g.pressing.delete(key);
    }
  }
  // While a press is on its way or a run is open, the page looks again every few seconds.
  function watchWork() {
    clearTimeout(g.pollTimer);
    const live = (g.data.goals || []).some(x => (x.drive || {}).running || ((x.drive || {}).queued || []).length);
    if (!(g.pressing.size || live) || ctx.state.activeView !== 'goals') return;
    g.pollTimer = setTimeout(() => { if (ctx.state.activeView === 'goals') refresh(); }, g.pressing.size ? 2500 : 3500);
  }
  function toggleResult(key, button) {
    // A question that is drawn whole on its row has nothing more to open.
    if (key.startsWith('ask:') && !button.classList.contains('is-cut') && !g.results.has(key)) return;
    const on = !g.results.has(key);
    if (on) g.results.add(key); else g.results.delete(key);
    button.setAttribute('aria-expanded', String(on));
    document.querySelectorAll(`#goals [data-result-fold="${key}"]`).forEach(fold => fold.classList.toggle('is-open', on));
  }

  async function change(id, changes) {
    try {
      const fresh = await post('/goals/update', { id, changes });
      g.data.goals = g.data.goals.map(x => (x.id === id ? { ...x, ...fresh } : x));
      await refresh();
    } catch (error) { showNotice(`Goal not changed: ${error.message}`, 'error', 8000); }
  }

  // ---- Data -----------------------------------------------------------------------------------------
  function render() {
    const host = frame();
    if (!host) return;
    host.setAttribute('aria-busy', 'false');
    renderList(); renderSettings();
    if (g.panel != null) renderPanel();
  }
  async function refresh({ throwOnError = false } = {}) {
    try {
      g.data = await api('/goals');
      g.loop = g.data; g.loopAt = Date.now();
      // The cards of writes the goals' runs hold for his yes, from the same list Approvals draws.
      if ((g.data.goals || []).some(x => x.drive && x.drive.held)) {
        try { const list = await api('/requests?state=pending'); g.pending = Array.isArray(list) ? list : (list.requests || []); }
        catch { g.pending = []; }
      } else g.pending = [];
      settlePresses();
      for (const [gid, a] of g.answering) {
        const goal = (g.data.goals || []).find(x => x.id === gid);
        const ask = goal && (goal.drive || {}).ask;
        if (a.done && (!ask || ask.request_id !== a.rid)) g.answering.delete(gid);
      }
      render();
      watchWork();
    } catch (error) {
      if (throwOnError) throw error;
      showNotice(`Goals not refreshed: ${error.message}`, 'error');
    }
  }

  // ---- Events ----------------------------------------------------------------------------------------
  document.addEventListener('click', event => {
    const t = event.target;
    if (!t.closest || !t.closest('#goals')) return;
    const sw = t.closest('[data-goal-switch]');
    if (sw) { const n = sw.dataset.goalSwitch; saveSetting(n, !g.data.settings[n]); return; }
    const edit = t.closest('[data-goal-edit]');
    if (edit) { g.editing = edit.dataset.goalEdit; renderSettings(); renderPanel(); return; }
    if (t.closest('[data-goal-choose]')) { g.choosing = true; renderPanel(); return; }
    const st = t.closest('[data-goal-status]');
    if (st) { g.choosing = false; change(g.panel, { status: st.dataset.goalStatus }); return; }
    const item = t.closest('[data-goal-item]');
    if (item) {
      const goal = g.data.goals.find(x => x.id === g.panel);
      const list = (goal.checklist || []).map((c, k) => (k === Number(item.dataset.goalItem) ? { ...c, done: !c.done } : c));
      change(g.panel, { checklist: list }); return;
    }
    const hit = sel => { const el = t.closest(sel); return el ? el : null; };
    const pair = text => { const [a, b] = String(text).split(':'); return [Number(a), b]; };
    const steps = id => ((g.data.goals.find(x => x.id === id) || {}).checklist || []).map(c => ({ ...c }));
    let el;
    if ((el = hit('[data-card-fire]'))) { if (!el.disabled) { el.disabled = true; fire(el.dataset.cardFire, el.dataset.action || 'run'); } return; }
    if ((el = hit('[data-card-result]'))) { toggleResult(el.dataset.cardResult, el); return; }
    if ((el = hit('[data-card-view]'))) { setView(Number(el.dataset.cardView)); return; }
    if ((el = hit('[data-pan]'))) { const [gid, dir] = el.dataset.pan.split(':'); panBy(Number(gid), Number(dir)); return; }
    if ((el = hit('[data-shape-open]'))) { toggleShape(el.dataset.shapeOpen); return; }
    if ((el = hit('[data-edge]'))) { const [gid, rest] = el.dataset.edge.split(':'); const to = rest.split('>')[1]; toggleShape(`${gid}:${to}`, el.dataset.edge); return; }
    if ((el = hit('[data-unlink]'))) { const [gid, rest] = el.dataset.unlink.split(':'); const [from, to] = rest.split('>'); el.disabled = true; g.shapeEdge = ''; unlinkStep(Number(gid), from, to); return; }
    if ((el = hit('[data-link]'))) { const [gid, rest] = el.dataset.link.split(':'); const [from, to] = rest.split('>'); el.disabled = true; linkStep(Number(gid), from, to); return; }
    if ((el = hit('[data-add-after]'))) {
      const [gid, sid] = el.dataset.addAfter.split(':'); const set = g.addAfter.get(Number(gid)) || new Set();
      if (set.has(sid)) set.delete(sid); else set.add(sid);
      g.addAfter.set(Number(gid), set);
      const on = set.has(sid); el.classList.toggle('is-on', on); el.setAttribute('aria-pressed', String(on));
      return;
    }
    if ((el = hit('[data-add-save]'))) { const form = document.querySelector(`#goal-list-card [data-card-save="add:${el.dataset.addSave}"]`); if (form) saveCardField(form.dataset.cardSave, form.querySelector('input').value); return; }
    if ((el = hit('[data-card-talk]'))) { toggleTalk(Number(el.dataset.cardTalk), el); return; }
    if ((el = hit('[data-card-pick]'))) {
      const [gid, n] = pair(el.dataset.cardPick);
      const ask = ((g.data.goals.find(x => x.id === gid) || {}).drive || {}).ask;
      if (!el.disabled && ask) answerAsk(gid, (ask.choices || [])[Number(n)]);
      return;
    }
    if ((el = hit('[data-card-toggle]'))) {
      const [id, k] = pair(el.dataset.cardToggle);
      const list = steps(id); list[Number(k)].done = !list[Number(k)].done;
      setCard(null); saveSteps(id, list); return;
    }
    if ((el = hit('[data-card-del]'))) { const [id, k] = pair(el.dataset.cardDel); setCard(null); saveSteps(id, steps(id).filter((_, n) => n !== Number(k))); return; }
    if ((el = hit('[data-card-step]'))) { const [id, k] = pair(el.dataset.cardStep); setCard({ id, kind: 'step', k: Number(k) }); return; }
    if ((el = hit('[data-card-add]'))) { const id = Number(el.dataset.cardAdd); setCard(g.card && g.card.kind === 'add' && g.card.id === id ? null : { id, kind: 'add' }); return; }
    if ((el = hit('[data-card-title]'))) { setCard({ id: Number(el.dataset.cardTitle), kind: 'title' }); return; }
    if ((el = hit('[data-card-status]'))) { const id = Number(el.dataset.cardStatus); setCard(g.card && g.card.kind === 'status' && g.card.id === id ? null : { id, kind: 'status' }); return; }
    if ((el = hit('[data-card-set]'))) { const [id, status] = pair(el.dataset.cardSet); setCard(null); change(id, { status }); return; }
    if (t.closest('.goal-edit')) return;
    const fold = t.closest('[data-goal-fold]');
    if (fold) {
      const key = fold.dataset.goalFold, card = fold.closest('.goal-rest');
      if (g.folds.has(key)) g.folds.delete(key); else g.folds.add(key);
      const on = g.folds.has(key);
      card.classList.toggle('is-open', on); fold.setAttribute('aria-expanded', String(on));
      return;
    }
    const row = t.closest('[data-goal-open]');
    if (row) { const id = Number(row.dataset.goalOpen); if (g.panel === id) closePanel(); else openPanel(id); return; }
    if (t.closest('[data-goal-close]')) closePanel();
  });
  // A new width may change which view fits: the cards are drawn again once the window stops changing.
  window.addEventListener('resize', () => {
    clearTimeout(g.resizeT);
    g.resizeT = setTimeout(() => { if (ctx.state.activeView === 'goals') renderList(); }, 200);
  });
  let linking = null;
  document.addEventListener('pointerdown', event => {
    const h = event.target.closest && event.target.closest('[data-link-from]');
    if (!h || event.button !== 0) return;
    const [gid, sid] = h.dataset.linkFrom.split(':');
    linking = { gid: Number(gid), from: sid, node: h.closest('.gn-node') };
    linking.node.classList.add('is-linking');
    event.preventDefault();
  });
  document.addEventListener('pointerup', event => {
    if (!linking) return;
    const { gid, from, node } = linking;
    node.classList.remove('is-linking');
    linking = null;
    const over = document.elementFromPoint(event.clientX, event.clientY);
    const target = over && over.closest && over.closest('.gn-node');
    if (!target || target === node) return;
    // dragged from a step onto a later one: the later one waits on it
    linkStep(gid, from, target.dataset.node);
  });
  document.addEventListener('keydown', event => {
    const row = event.target.closest && (event.target.matches('[data-goal-fold]') ? event.target : event.target.closest('[data-goal-open]'));
    if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); return; }
    if (event.key === 'Escape' && ctx.state.activeView === 'goals' && g.card) { event.preventDefault(); setCard(null); return; }
    if (event.key === 'Escape' && ctx.state.activeView === 'goals') {
      if (g.editing || g.choosing) { g.editing = ''; g.choosing = false; renderSettings(); renderPanel(); }
      else if (g.panel != null) closePanel();
    }
  });
  document.addEventListener('submit', event => {
    const hoursForm = event.target.closest && event.target.closest('[data-hours-form]');
    if (hoursForm) {
      event.preventDefault();
      const [gid, sid] = hoursForm.dataset.hoursForm.split(':');
      const v = Number(hoursForm.elements.v.value);
      if (v >= 0) shapePlan(Number(gid), plan => { const a = plan.find(x => x.id === sid); if (a) a.hours = v; });
      return;
    }
    const nameForm = event.target.closest && event.target.closest('[data-name-form]');
    if (nameForm) {
      event.preventDefault();
      const [gid, sid] = nameForm.dataset.nameForm.split(':');
      const v = String(nameForm.elements.v.value || '').replace(/\s+/g, ' ').trim();
      if (v) shapePlan(Number(gid), plan => { const a = plan.find(x => x.id === sid); if (a) a.text = v; });
      return;
    }
    const sayForm = event.target.closest && event.target.closest('[data-card-say]');
    if (sayForm) { event.preventDefault(); say(Number(sayForm.dataset.cardSay), sayForm); return; }
    const answerForm = event.target.closest && event.target.closest('[data-card-answer]');
    if (answerForm) { event.preventDefault(); answerAsk(Number(answerForm.dataset.cardAnswer), answerForm.elements.v.value); return; }
    const cardForm = event.target.closest && event.target.closest('[data-card-save]');
    if (cardForm) { event.preventDefault(); saveCardField(cardForm.dataset.cardSave, cardForm.querySelector('input').value); return; }
    const form = event.target.closest('[data-goal-save]');
    if (!form) return;
    event.preventDefault();
    const key = form.dataset.goalSave;
    const v = form.elements.v.value;
    g.editing = '';
    if (key.startsWith('set:')) { saveSetting(key.slice(4), Number(v)); return; }
    if (key === 'target') change(g.panel, { target: v === '' ? null : Number(v) });
    if (key === 'due') change(g.panel, { due: v || null });
    if (key === 'cadence') change(g.panel, { cadence_hours: Number(v) });
  });
  document.addEventListener('focusout', event => {
    const cardForm = event.target.closest && event.target.closest('[data-card-save]');
    if (cardForm) {
      // Leaving the field keeps what was typed, unless the next thing touched is this row's own trash.
      const to = event.relatedTarget;
      if (to && to.closest && (to.closest('[data-card-del]') || to.closest('.gn-add-after'))) return;
      // A new step is added by Enter or its Add button (its predecessors are picked beside it), never by leaving it.
      if (String(cardForm.dataset.cardSave).startsWith('add:')) return;
      const key = cardForm.dataset.cardSave, value = cardForm.querySelector('input').value;
      setTimeout(() => { if (g.card && document.body.contains(cardForm)) saveCardField(key, value); }, 0);
      return;
    }
    const form = event.target.closest && event.target.closest('[data-goal-save]');
    if (form && g.editing && !form.contains(event.relatedTarget)) setTimeout(() => { if (g.editing) { g.editing = ''; renderSettings(); renderPanel(); } }, 150);
  });

  // ---- The Overview diagram's Goals node, wired to the heartbeat ----------------------------------------------
  function loopNode() {
    const goals = g.loop ? g.loop.goals : null;
    const open = goals ? goals.filter(x => ['active', 'waiting', 'blocked'].includes(x.status)) : [];
    const waiting = open.filter(x => x.status !== 'active').length;
    const met = goals ? goals.filter(x => x.status === 'met').length : 0;
    return { title: 'Goals', icon: 'goal', route: 'goals', num: goals ? String(open.length) : '–', unit: 'open',
      chips: [[`${waiting} waiting`, waiting ? 'waiting' : ''], [`${met} met`, met ? 'done' : '']], goals: goals || [] };
  }
  function ensureLoop(redraw) {
    if (g.loopBusy || Date.now() - g.loopAt < 30000) return;
    g.loopBusy = true;
    api('/goals?limit=100').then(data => { g.loop = data; }).catch(() => { g.loop = g.loop || { goals: [] }; })
      .finally(() => { g.loopBusy = false; g.loopAt = Date.now(); redraw(); });
  }

  return { refresh, loopNode, ensureLoop, invalidate: () => { if (ctx.state.activeView === 'goals') refresh(); } };
}
