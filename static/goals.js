// The Goals view: outcomes Blatbot keeps working toward after any one run ends. Rows share
// columns with their heading (the goal, a meter against its target, its status, the next step,
// when it was last checked, when it is due); a click opens a side panel that pushes the page
// over with the outcome, the metric's history, the checklist, the log and the linked asks and
// runs. Status, target, due and cadence change by clicking the value. Loaded by console.js.

import { logoFor } from './logos.js?v=pass9';
import { whatIsLeft, columnsOf, gridFor, orderNet, placeNet, uprights, hop, around, between } from './goalnet.js?v=pass9';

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

// A tool's own name (connection_add) reads as words.
const plainWords = text => String(text || '').replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, m => m.replace(/_/g, ' '));

// A goal set by the owner (its origin is the owner's first name, as the page knows it) shows the person icon.
export function originIconFor(by, owner) {
  const who = String(owner || '').trim().toLowerCase();
  if (who && String(by || '').trim().toLowerCase() === who) return 'user';
  return ORIGIN_ICON[by] || 'check';
}

// ---- Lengths of time, short ---------------------------------------------------------------------------------------
// Hours as a value on the drawing: 0.5 h, 24 h, 18 d. Pure, so tests/ hold it.
export function shortSpan(hours) {
  const h = Number(hours);
  if (!(h > 0)) return '';
  if (h < 0.25) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h >= 36) return `${Math.round(h / 24)} d`;
  return `${h >= 10 ? Math.round(h) : Math.round(h * 10) / 10} h`;
}

// ---- The step Blatbot takes next (the owner, 2026-12-21: the plan he accepted, "the next step is marked") ----------
// The gateway marks each step of a goal's plan `ready` when every step it waits on is done. Of those, the ones
// Blatbot itself takes next are the ones that are not a reply someone else owes (kind "reply") and not the step a
// question to him is about; with steps on parallel paths, every such one is next. A goal with no plan yet (a plain
// checklist) takes its first open item next. The step a question to him is about: the ready reply step when there is
// one, else the only ready step, else the first open one. Pure, so tests/ hold it.
const stepIdOf = (c, k) => (c && c.id) || `s${k + 1}`;
export function askStepId(goal) {
  const ask = ((goal || {}).drive || {}).ask;
  if (!ask || ask.kind !== 'answer') return '';
  const acts = (((goal.project || {}).plan || {}).activities || []).filter(a => !a.done);
  const ready = acts.filter(a => a.ready);
  const reply = ready.find(a => a.kind === 'reply');
  if (reply) return reply.id;
  if (ready.length === 1) return ready[0].id;
  const list = goal.checklist || [];
  const k = list.findIndex(c => !c.done);
  return k < 0 ? '' : stepIdOf(list[k], k);
}
export function nextStepIds(goal) {
  const acts = ((((goal || {}).project || {}).plan || {}).activities || []);
  const asked = askStepId(goal);
  if (acts.length) {
    return new Set(acts.filter(a => !a.done && a.ready && a.kind !== 'reply' && a.id !== asked
      && !['running', 'yes', 'failed', 'declined'].includes(a.state)).map(a => a.id));
  }
  const list = (goal || {}).checklist || [];
  const k = list.findIndex(c => !c.done);
  const sid = k < 0 ? '' : stepIdOf(list[k], k);
  return new Set(sid && sid !== asked ? [sid] : []);
}

// ---- How often Blatbot works on a goal, in his words (2026-12-21) ----------------------------------------------
// The goal's cadence (hours between its looks) is one value in its opened panel; a click opens these four choices in
// place, and a choice is saved as `cadence_hours` (POST /goals/update). A cadence set some other way reads the same way.
export const RHYTHMS = [[1, 'Every hour'], [6, 'Every 6 hours'], [24, 'Daily'], [168, 'Weekly']];
export function rhythmWords(seconds) {
  const h = Number(seconds) / 3600;
  if (!(h > 0)) return '–';
  const named = RHYTHMS.find(([n]) => Math.abs(n - h) < 1e-6);
  if (named) return named[1];
  const round = v => +v.toFixed(1);
  if (h < 1) return `Every ${round(h * 60)} minutes`;
  if (h % 168 === 0) return `Every ${h / 168} weeks`;
  if (h % 24 === 0) return `Every ${h / 24} days`;
  return `Every ${round(h)} hours`;
}

// ---- A goal's run history, as rows (2026-12-21: "replace the label/value blob with the run history as rows and the
// things the goal has produced") ------------------------------------------------------------------------------------
// One row per run (the gateway's drive.runs, newest first): which step it was as the subject (a run on no one step is
// the goal's own check), what it came to as the one status word, a muted preview of its line, when. Never an id.
const RUN_WORD = { running: ['Running', 'run'], yes: ['Waiting on you', 'wait'], done: ['Done', 'ok'], failed: ['Failed', 'bad'],
  declined: ['Declined', 'bad'] };
// A run a restart cut off is not the step's failure: the gateway ends that run and puts the step back in line. The
// gateway records such a run as failed with these words, so it is told apart here. Pure, so tests/ hold it.
export const cutOff = run => !!run && run.state === 'failed' && /^interrupted by a restart$/i.test(String(run.line || '').trim());
const runLine = run => (cutOff(run) ? 'Cut off by a restart' : String(run.line || '').replace(/\s*#\d+\b/g, ''));
export function runRow(run) {
  const r = run || {};
  const [word, tone] = cutOff(r) ? ['Cut off', 'off'] : RUN_WORD[r.state] || ['Done', 'ok'];
  const clean = s => String(s || '').replace(/\s*#\d+\b/g, '').replace(/\s*\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
  const step = clean(r.step).replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, m => m.replace(/_/g, ' '));
  return { subject: step || 'Check', word, tone, preview: clean(r.state === 'running' ? r.doing : r.line && runLine(r)), at: r.at || 0,
    made: (r.made || []).filter(m => m && (m.title || m.name)) };
}
// The real mark of a thing a run made: the product its link is on (a pull request on GitHub, a draft in Gmail, a
// document in Google Drive), as logos.js names it; '' when the link is on none of them.
const HOST_MARK = [[/(^|\.)github\.com$/, 'github'], [/^mail\.google\.com$/, 'gmail'], [/^(docs|drive|sheets)\.google\.com$/, 'drive'],
  [/^calendar\.google\.com$/, 'calendar'], [/(^|\.)notion\.(so|site)$/, 'notion'], [/(^|\.)slack\.com$/, 'slack'],
  [/^outlook\.(office|live)\.com$|(^|\.)outlook\.com$/, 'outlook'], [/(^|\.)linear\.app$/, 'linear'], [/(^|\.)vercel\.app$/, 'vercel']];
export function madeMark(link) {
  let host = '';
  try { host = new URL(String(link || '')).hostname.toLowerCase(); } catch { return ''; }
  const hit = HOST_MARK.find(([re]) => re.test(host));
  return hit ? hit[1] : '';
}

// ---- A step's state ----------------------------------------------------------------------------------------------
// The step's own state says whether it failed; its last run is history. Only a plain checklist, which the gateway
// keeps no step state for, is read from its last run.
export function stepState({ done, act = {}, run = null, planned = false, asked = false, next = false }) {
  if (done) return act.skipped ? 'skipped' : 'done';
  if ((run && run.state === 'running') || act.state === 'running') return 'running';
  if (asked || act.state === 'yes' || (run && run.state === 'yes')) return 'him';
  if (act.state === 'failed' || act.state === 'declined' || (!planned && !!run && run.state === 'failed' && !cutOff(run))) return 'failed';
  // the step Blatbot takes next (nextStepIds); one that waits on a day or on someone else's reply waits, whoever is ready
  if (next && act.state !== 'waiting') return 'ready';
  return act.state === 'waiting' || (act.ready && act.kind === 'reply') ? 'waiting' : 'later';
}

export function initGoals(ctx) {
  const { api, post, icon, relTime, formatTime, showNotice } = ctx;
  const originIcon = by => originIconFor(by, ctx.ownerName && ctx.ownerName());
  const esc = ctx.escapeHTML;
  const g = { data: null, panel: null, editing: '', choosing: false, busy: new Set(), help: new Set(), folds: new Set(), card: null, loop: null, loopAt: 0, loopBusy: false,
    pressing: new Map(), notStarted: new Map(), results: new Set(), pollTimer: 0, answering: new Map(), talk: new Map(), talkTimer: 0, pending: [], addAfter: new Map(), cardW: 0, resizeT: 0,
    step: '', picking: '', removing: '', seen: new Set(), stale: false, sideStale: false, widthWatch: null, doneOpen: new Set(), nets: new Map(), placed: new Map() };

  // A goal's status, the one way a status is shown (2026-12-21): a plain word, coloured by tone, no stamp.
  const GOAL_TONE = { proposed: 'ok', active: 'run', waiting: 'wait', blocked: 'wait', paused: 'off', met: 'ok', dropped: 'off' };
  const stamp = status => `<span class="st" data-tone="${GOAL_TONE[status] || 'off'}">${esc((STATUS[status] || STATUS.proposed).word)}</span>`;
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
  const due = ts => (ts ? formatTime(ts) : '–');

  function frame() {
    const host = document.getElementById('goals-content');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = '<div id="goal-list-card" class="goal-cards"></div><div id="goal-settings-card"></div>';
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
  // A card (the owner, 2026-12-21: "there is too many icons per card. i don't know what literally any of them do"):
  // its header is the goal's mark, its name, a stamp only when it is not simply under way, its meter, Run (Stop while
  // it works) and the chevron that opens it. A step at rest is its state mark, its name, its duration and slack as
  // values, and at most one named control. Everything else about a step opens in place when its row is clicked.
  const editing = (goal, kind, k) => g.card && g.card.id === goal.id && g.card.kind === kind && (k == null || g.card.k === k);

  // ---- Work, started from the card (the owner, 2026-12-21: "like actually being able to interface witih them",
  // "and perhaps being able to fire some off") -------------------------------------------------------------------
  // Run on a card starts work on the goal now; Run on a step starts that step's own run. A press is one event into
  // the gateway's inbox (POST /goals/fire); the button turns into its running mark at once and cannot be pressed
  // again while the press is on its way or the run is open.
  const RUN_MARK = { failed: { word: 'Failed' }, none: { word: 'Not started' } };
  const stepId = (c, k) => c.id || `s${k + 1}`;
  const pressKey = (id, sid) => (sid ? `${id}:${sid}` : `${id}`);
  const queuedFor = (goal, sid) => ((goal.drive || {}).queued || []).some(q => (q.step || '') === (sid || ''));
  const starting = (goal, sid) => g.pressing.has(pressKey(goal.id, sid)) || queuedFor(goal, sid);
  const spinner = label => `<span class="goal-spin" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8"/></svg></span>`;
  // What a run came to, opened in place (prose after a click may run over lines): its own line, then the real things
  // it made, each a link with its mark (a pull request, a draft, a file, a page), never an id.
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
    const line = runLine(run) || (run.state === 'yes' ? 'Waiting on your yes.' : '');
    const made = madeLinks(run);
    if (!line && !made) return '';
    return `<div class="goal-result${open ? ' is-open' : ''}" data-result-fold="${key}"><div><div class="goal-result-in">${line ? `<p>${esc(line)}</p>` : '<p></p>'}${run.at ? `<span>${esc(relTime(run.at))}</span>` : ''}${made ? `<div class="goal-made-list">${made}</div>` : ''}</div></div></div>`;
  }
  const STEP_WORD = { done: 'Done', skipped: 'Skipped', running: 'Running', failed: 'Failed', him: 'Waiting on you',
    ready: 'Ready', waiting: 'Waiting', later: 'Later' };
  const STEP_TONE = { done: 'ok', skipped: 'off', running: 'run', failed: 'bad', him: 'wait', ready: 'ok', waiting: 'off', later: 'off' };
  const STEP_GLYPH = { failed: '<i class="g-x"></i>', him: '<i class="g-him"></i>', ready: '<i class="g-dot"></i>', waiting: '<i class="g-clock"></i>' };
  // A step's one control at rest, named: Run on a ready step, Stop on a running one, Retry on a failed one; while a
  // press is on its way, what it is doing (Starting, Stopping, Skipping).
  function stepControl(goal, sid, words, st) {
    const key = pressKey(goal.id, sid);
    const p = g.pressing.get(key);
    if (p || queuedFor(goal, sid)) {
      const word = { stop: 'Stopping', skip: 'Skipping' }[(p || {}).action] || 'Starting';
      return `<button type="button" class="goal-run is-on is-step" disabled aria-label="${esc(words)}: ${word}">${spinner(word)}<span>${word}</span></button>`;
    }
    // what waits on him: its one action opens the step beside the drawing, with the question or the write it holds
    if (st.onHim) {
      if (g.answering.has(goal.id)) return `<button type="button" class="goal-run is-on is-step" disabled>${spinner('Sending')}<span>Sending</span></button>`;
      return `<button type="button" class="goal-act" data-step-open="${key}" aria-label="${st.asked ? 'Answer' : 'Review'} ${esc(words)}">${st.asked ? 'Answer' : 'Review'}</button>`;
    }
    if (st.busy) return `<button type="button" class="goal-run is-step is-stop" data-card-fire="${key}" data-action="stop" aria-label="Stop ${esc(words)}">${icon('close')}<span>Stop</span></button>`;
    if (st.failed) return `<button type="button" class="goal-run is-step" data-card-fire="${key}" data-action="run" aria-label="Retry ${esc(words)}">${icon('refresh')}<span>Retry</span></button>`;
    if (st.ready && !st.reply) return `<button type="button" class="goal-run is-step" data-card-fire="${key}" data-action="run" aria-label="Run ${esc(words)}">${icon('runs')}<span>Run</span></button>`;
    return '';
  }
  function runButton(goal, sid, label) {
    const key = pressKey(goal.id, sid);
    if (starting(goal, sid)) return `<button type="button" class="goal-run is-on" disabled aria-label="${esc(label)}: starting">${spinner('Starting')}<span>Starting</span></button>`;
    return `<button type="button" class="goal-run${sid ? ' is-step' : ''}" data-card-fire="${key}" aria-label="${esc(label)}">${icon('runs')}<span>Run</span></button>`;
  }
  const field = (key, value, name) => `<form class="goal-edit" data-card-save="${key}"><input type="text" name="v" value="${esc(value)}" maxlength="${key.startsWith('title') ? 80 : 200}" aria-label="${esc(name)}" autocomplete="off" spellcheck="false"></form>`;
  // ---- What it waits on from him, answered on the card (the owner, 2026-12-21: when a goal is blocked or waiting on
  // him, the card shows what it needs as a control he can act on right there) ---------------------------------------
  // The goal's one open question is its first row, whole however long it is, and under it
  // its answers as buttons and a field for his own words. A press is the console's ordinary answer to that ask
  // (POST /requests/decide, decision "answer", his words): one answer event in the gateway, carried out once by the
  // goal's own decide, exactly as his tap or typed answer on Telegram. A write held for his yes leads to its card.
  function askRows(goal, ask) {
    const sent = g.answering.get(goal.id);
    const q = String(ask.question || '').replace(/\s*#\d+\b/g, '');
    const busy = sent ? ' disabled' : '';
    const picks = (ask.choices || []).map((c, n) => {
      const on = sent && sent.words === c;
      return `<button type="button" class="goal-pick${on ? ' is-on' : ''}" data-card-pick="${goal.id}:${n}"${busy}>${on ? (sent.done ? icon('check') : spinner('Sending')) : ''}<span>${esc(c)}</span></button>`;
    }).join('');
    const own = sent && !(ask.choices || []).includes(sent.words);
    return `<div class="goal-line is-blocked is-ask"><span class="goal-box is-stuck" aria-hidden="true">${icon('approvals')}</span><span class="goal-line-text">${esc(q)}</span></div>
      <form class="goal-answer" data-goal-answer="${goal.id}" autocomplete="off">${picks}<span class="goal-answer-field${own ? ' is-on' : ''}"><input type="text" name="v" maxlength="400" aria-label="Answer" spellcheck="false"${busy}${own ? ` value="${esc(sent.words)}"` : ''}><button type="submit" aria-label="Send answer"${busy}>${own && !sent.done ? spinner('Sending') : icon('send')}</button></span></form>`;
  }
  async function answerAsk(gid, words) {
    const goal = g.data.goals.find(x => x.id === gid);
    const ask = goal && (goal.drive || {}).ask;
    const text = String(words || '').replace(/\s+/g, ' ').trim();
    if (!ask || ask.kind !== 'answer' || !text || g.answering.has(gid)) return;
    g.answering.set(gid, { words: text, rid: ask.request_id, done: false });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    redraw();
    try {
      await post('/requests/decide', { id: ask.request_id, decision: 'answer', note: text });
      g.answering.set(gid, { words: text, rid: ask.request_id, done: true });
      redraw();
      await refresh();
    } catch (error) {
      g.answering.delete(gid); redraw();
      showNotice(`Not answered: ${error.message}`, 'error', 8000);
    }
  }

  // ---- Messages: the conversation with a goal, in its opened panel (the owner, 2026-12-21: a message box on a goal;
  // the reply shows on that goal) ---------------------------------------------------------------------------------
  // His messages from this box and the replies to them, then the box and Send. What he types is his own message about
  // this goal, through the console's one intake (POST /owner/message with the goal), and the reply is written back to
  // the console; console-asked is console-answered. While a reply is awaited the list shows the typing mark and the
  // page looks again every few seconds.
  function talkRows(id) {
    const t = g.talk.get(id) || { messages: [], sending: [] };
    const rows = [...(t.messages || [])];
    for (const s of t.sending) if (!rows.some(r => r.who === 'you' && r.text === s.text && r.at >= s.at - 120)) rows.push({ who: 'you', text: s.text, at: s.at, state: s.state });
    rows.sort((a, b) => a.at - b.at);
    const lastHis = [...rows].reverse().find(r => r.who === 'you');
    const awaiting = lastHis && !rows.some(r => r.who === 'bot' && r.at >= lastHis.at) && lastHis.state !== 'failed';
    const msgs = rows.map(r => `<div class="goal-msg is-${r.who === 'you' ? 'his' : 'bot'}${r.state === 'failed' ? ' is-failed' : ''}"><p>${esc(String(r.text || '').replace(/\s*#\d+\b/g, ''))}</p></div>`).join('')
      + (awaiting ? `<div class="goal-msg is-bot is-typing" role="status" aria-label="Writing"><i></i><i></i><i></i></div>` : '');
    return msgs ? `<div class="goal-msgs">${msgs}</div>` : '';
  }
  function talkBlock(goal) {
    return `<section class="prep-block goal-talk-block" data-talk="${goal.id}"><h3>Messages</h3>${talkRows(goal.id)}
        <form class="goal-say" data-card-say="${goal.id}" autocomplete="off"><input type="text" name="v" maxlength="8000" aria-label="Message" spellcheck="true"><button type="submit" class="goal-send">Send</button></form>
      </section>`;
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
  // The conversation is redrawn on its own, so the box keeps what he is typing.
  function redrawTalk(id) {
    const host = document.querySelector(`#goal-side-body [data-talk="${id}"]`);
    if (!host) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = talkRows(id);
    const fresh = tmp.querySelector('.goal-msgs');
    const old = host.querySelector('.goal-msgs');
    if (old && fresh) old.replaceWith(fresh); else if (fresh) host.querySelector('h3').after(fresh); else if (old) old.remove();
    const list = host.querySelector('.goal-msgs');
    if (list) list.scrollTop = list.scrollHeight;
  }
  function watchTalk() {
    clearTimeout(g.talkTimer);
    const id = g.panel;
    const t = id != null && g.talk.get(id);
    if (!t) return;
    const rows = [...t.messages, ...t.sending.map(s => ({ who: 'you', ...s }))];
    const lastHis = rows.filter(r => r.who === 'you').sort((a, b) => b.at - a.at)[0];
    const waiting = lastHis && lastHis.state !== 'failed' && !t.messages.some(r => r.who === 'bot' && r.at >= lastHis.at) && Date.now() / 1000 - lastHis.at < 20 * 60;
    if (waiting && ctx.state.activeView === 'goals') g.talkTimer = setTimeout(() => { if (g.panel === id) loadTalk(id); }, 3000);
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

  // ---- One step ---------------------------------------------------------------------------------------------------
  function stepModel(goal, c, k, acts, marks, plan) {
    const id = goal.id;
    const sid = stepId(c, k), act = acts.get(sid) || {}, run = act.run || null, key = pressKey(id, sid);
    const asks = !!marks.asked && sid === marks.asked;
    const state = stepState({ done: c.done, act, run, planned: !!plan.planned, asked: asks, next: marks.next.has(sid) });
    const busy = state === 'running', onHim = state === 'him', failed = state === 'failed', isNext = state === 'ready';
    const asked = asks && onHim;
    const local = g.notStarted.get(key);
    const shown = busy ? null : local ? { state: 'none', line: local.line, at: local.at } : run;
    const words = plainWords(c.text);
    const box = busy || starting(goal, sid)
      ? `<span class="goal-box is-running">${spinner(busy ? 'Running' : 'Starting')}</span>`
      : `<button type="button" class="goal-box st-${state}" role="checkbox" aria-checked="${!!c.done}" aria-label="${esc(words)}: ${esc(STEP_WORD[state])}" title="${esc(STEP_WORD[state])}" data-card-toggle="${id}:${k}">${c.done ? icon('check') : STEP_GLYPH[state] || ''}</button>`;
    const control = c.done ? '' : stepControl(goal, sid, words, { busy, failed, onHim, asked, ready: isNext && !!act.ready, reply: act.kind === 'reply' });
    const timed = !!plan.timed;
    // a plain checklist with no plan is taken in its order, one after the other
    const after = acts.size ? act.after || [] : k ? [stepId(goal.checklist[k - 1], k - 1)] : [];
    return { c, k, sid, act, run, key, busy, shown, state, asked, box, control, words, timed, isNext, open: g.panel === id && g.step === sid,
      critical: !c.done && timed && !!act.critical, after, done: !!c.done };
  }
  function modelOf(goal) {
    const plan = (goal.project || {}).plan || {};
    const acts = new Map((plan.activities || []).map(a => [a.id, a]));
    const marks = { next: nextStepIds(goal), asked: askStepId(goal) };
    return (goal.checklist || []).map((c, k) => stepModel(goal, c, k, acts, marks, plan));
  }
  // The value at a step's end: how long it takes, or how long until the day it waits for.
  const until = m => (m.state === 'waiting' && m.c.at ? shortSpan((Number(m.c.at) - Date.now() / 1000) / 3600) : '');
  const durValue = m => until(m) || (m.act.hours_set ? `${hrs(m.act.hours)} h` : '');
  const slackValue = m => (m.timed && !m.c.done && !m.critical && m.act.slack_hours != null ? `+${hrs(m.act.slack_hours)} h` : '');
  // A step opened, in the panel beside the drawing: what it asks of him first (the question with its answers, or the
  // write it holds), then its values and controls by name. Its name is changed where it stands (Enter or leaving keeps it,
  // Escape leaves it as it was); the steps it waits on are chips, each removable, and Add offers the others by name (the
  // gateway refuses a loop); Remove asks once more.
  function stepOpen(goal, m, model) {
    const key = `${goal.id}:${m.sid}`;
    // offered: every step it does not wait on yet, except itself and the steps that already wait on it (a loop)
    const later = new Set([m.sid]);
    for (let grew = true; grew;) { grew = false; for (const x of model) if (!later.has(x.sid) && x.after.some(d => later.has(d))) { later.add(x.sid); grew = true; } }
    const others = model.filter(x => !later.has(x.sid) && !m.after.includes(x.sid));
    const waits = m.after.map(d => model.find(x => x.sid === d)).filter(Boolean).map(p => `<span class="gn-chip${p.done ? ' is-done' : ''}">${p.done ? icon('check') : ''}<span>${esc(p.words)}</span><button type="button" data-unlink="${goal.id}:${esc(p.sid)}>${esc(m.sid)}" aria-label="Stop waiting on ${esc(p.words)}">${icon('close')}</button></span>`).join('');
    const picking = g.picking === key;
    const offer = others.map(x => `<button type="button" class="gn-add-wait" data-link="${goal.id}:${esc(x.sid)}>${esc(m.sid)}"${picking ? '' : ' tabindex="-1"'}><span>${esc(x.words)}</span></button>`).join('');
    const add = others.length ? `<button type="button" class="gs-btn gs-add" data-step-pick="${key}" aria-expanded="${picking}">${icon('plus')}<span>Add</span></button>` : '';
    const hours = m.act.hours_set ? +Number(m.act.hours).toFixed(2) : '';
    const run = m.shown;
    const line = run ? runLine(run) : '';
    const made = run ? madeLinks(run) : '';
    const last = line || made ? `<div class="gs-row is-top"><b>Last run</b><div class="gs-run">${line ? `<p>${esc(line)}</p>` : ''}${run.at ? `<span>${esc(relTime(run.at))}</span>` : ''}${made ? `<div class="goal-made-list">${made}</div>` : ''}</div></div>` : '';
    const a = m.act;
    const times = m.timed && !m.done && a.earliest_start != null
      ? `<div class="gs-row"><b>Times</b><div class="gn-times"><span><b>Early</b>${esc(hrs(a.earliest_start))}–${esc(hrs(a.early_finish))} h</span><span><b>Late</b>${esc(hrs(a.latest_start))}–${esc(hrs(a.late_finish))} h</span><span><b>Slack</b>${esc(hrs(a.slack_hours))} h</span></div></div>` : '';
    const removing = g.removing === key;
    const acts = [
      m.state === 'him' ? '' : m.control,
      m.done ? '' : `<button type="button" class="gs-btn" data-card-fire="${m.key}" data-action="skip" aria-label="Skip ${esc(m.words)}">Skip</button>`,
      `<button type="button" class="gs-btn is-remove${removing ? ' is-sure' : ''}" data-step-remove="${key}">${removing ? 'Remove?' : 'Remove'}</button>`,
    ].join('');
    const ask = (goal.drive || {}).ask;
    const held = m.state === 'him' && !m.asked ? heldCard(goal) : '';
    const his = m.asked && ask ? `<section class="prep-block gs-ask">${askRows(goal, ask)}</section>`
      : m.state === 'him' ? `<section class="prep-block gs-ask">${held || '<a class="goal-act" href="/console/approvals" data-route="approvals">Review</a>'}</section>` : '';
    return `<header class="prep-side-head gs-head">${m.box}<div><textarea class="gs-name" rows="1" data-step-name="${key}" maxlength="200" aria-label="Name" spellcheck="false">${esc(m.c.text)}</textarea></div><button type="button" class="prep-close" data-goal-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>
      <div class="prep-side-scroll goal-ctl">${his}<section class="prep-block gs-in">
        <div class="gs-row"><b>Goal</b><button type="button" class="gs-goal" data-goal-end="${goal.id}">${esc(goal.title)}</button></div>
        <div class="gs-row"><b>Status</b><span><span class="st" data-tone="${STEP_TONE[m.state]}">${esc(STEP_WORD[m.state])}</span></span></div>
        ${m.state === 'waiting' && m.c.at ? `<div class="gs-row"><b>Until</b><span>${esc(formatTime(m.c.at))}</span></div>` : ''}
        <div class="gs-row"><b>Duration</b><span class="gs-hours"><input type="number" data-step-hours="${key}" min="0" max="1440" step="0.25" value="${esc(hours)}" aria-label="Duration in hours"><span>h</span></span></div>
        <div class="gs-row is-top"><b>Waits on</b><span class="gn-chips">${waits}${add}</span></div>
        <div class="gs-pick${picking ? ' is-open' : ''}" data-pick-fold="${key}"><div><div class="gs-pick-in"><span class="gn-chips">${offer}</span></div></div></div>
        ${last}${times}
        <div class="gs-row"><span></span><span class="gs-acts">${acts}</span></div>
      </section></div>`;
  }
  // A row: its state mark on its lane in the gutter, its name, then fixed columns: its duration and slack when the
  // plan has real times, and its one control. What it waits on is the lanes. A click on the row opens it in the panel.
  function stepRow(goal, m, timed) {
    const key = `${goal.id}:${m.sid}`;
    const st = ` st-${m.state}`;
    const cols = timed ? `<span class="gr-val" title="Duration">${esc(durValue(m))}</span><span class="gr-val is-slack" title="Slack">${esc(slackValue(m))}</span>` : '';
    return `<div class="goal-line gr-row${st}${m.c.done ? ' is-done' : ''}${m.isNext ? ' is-next' : ''}${m.critical ? ' is-critical' : ''}${m.busy ? ' is-running' : ''}${m.open ? ' is-open' : ''}${timed ? ' is-timed' : ''}" data-row="${esc(m.sid)}" data-step-open="${key}" style="--lane:${m.lane || 0}">
        ${m.box}<button type="button" class="goal-line-text" aria-expanded="${m.open}">${esc(m.words)}</button>${cols}<span class="gr-ctl">${m.control}</span>
      </div>`;
  }
  // The last row: Add step. Pressed, it becomes the new step's field, and under it the steps it waits on to pick.
  function addRow(goal, model) {
    const id = goal.id;
    const adding = editing(goal, 'add');
    if (!adding) g.seen.delete(`add:${id}`);
    const picks = g.addAfter.get(id) || new Set();
    const head = adding ? field(`add:${id}`, g.addText || '', 'New step') : `<button type="button" class="gs-btn gs-addstep" data-card-add="${id}">${icon('plus')}<span>Add step</span></button>`;
    const chips = model.map(m => `<button type="button" class="gn-add-wait${picks.has(m.sid) ? ' is-on' : ''}" data-add-after="${id}:${esc(m.sid)}" aria-pressed="${picks.has(m.sid)}">${picks.has(m.sid) ? icon('check') : ''}<span>${esc(m.words)}</span></button>`).join('');
    return `<div class="goal-line gr-row is-add${adding ? ' is-editing' : ''}"><span class="gr-gut"></span>${head}</div>
      <div class="gs-fold gs-add-fold${adding && g.seen.has(`add:${id}`) ? ' is-open' : ''}"${adding ? ` data-open-key="add:${id}"` : ''}><div><div class="gs-in">
        ${chips ? `<div class="gs-row"><b>Waits on</b><span class="gn-chips">${chips}</span></div>` : ''}
        <div class="gs-row"><span></span><span class="gs-acts"><button type="button" class="gs-btn is-main" data-add-save="${id}">Add</button><button type="button" class="gs-btn" data-add-cancel="${id}">Cancel</button></span></div>
      </div></div></div>`;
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
  // Drawn once the rows are laid out (and again while a step opened under a row moves the rows below it).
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
  // The rows, where the drawing has no room (a phone, a very deep goal): what is left, with its lanes; the finished steps
  // are one row above them that opens.
  function rowsHTML(goal, model, plan, left) {
    const by = new Map(model.map(m => [m.sid, m]));
    const open = left.open.map(s => ({ ...by.get(s.sid), after: s.after }));
    const lm = laneModel(open);
    for (const m of open) m.lane = lm.laneOf.get(m.sid);
    const edges = lm.edges.map(e => ({ ...e, critical: by.get(e.from).critical && by.get(e.to).critical }));
    const data = esc(JSON.stringify({ edges, laneOf: Object.fromEntries(lm.laneOf) }));
    const shown = g.doneOpen.has(goal.id);
    const done = left.done.length ? `<div class="goal-line gr-row is-stack" data-done-open="${goal.id}"><span class="goal-box st-done" aria-hidden="true">${icon('check')}</span><button type="button" class="goal-line-text" aria-expanded="${shown}">Done</button><span class="gn-pips" aria-hidden="true">${pips(left.done)}</span></div>${shown ? left.done.map(sid => stepRow(goal, by.get(sid), !!plan.timed)).join('') : ''}` : '';
    const rows = lm.order.map(m => stepRow(goal, m, !!plan.timed)).join('');
    return `<div class="goal-rows-view" data-lanes="${data}" style="--lanes:${lm.lanes}"><svg class="gr-lanes" aria-hidden="true"></svg>${done}${rows}${addRow(goal, model)}</div>`;
  }
  const pips = done => done.slice(0, 12).map(() => '<i></i>').join('');

  // ---- The drawing (2026-12-24; goalnet.js lays it out) ------------------------------------------------------------
  // What is left of the goal, left to right into the goal itself. A box in the first column can move now or waits only on
  // something outside; every column after it waits on the one before. A box says its state by its mark and its colour, and
  // carries at most one control. Finished steps are one narrow stack at the left, a check for each, that opens to their
  // names. The path that decides when the goal is finished (the gateway's critical path, only when the plan has real
  // times) is the heavy line along the top; at its end the goal, with the time left.
  const HEAVY = { him: 0, running: 1, failed: 2, ready: 3, waiting: 4, later: 5 };
  function networkHTML(goal, model, plan, left, grid) {
    const by = new Map(model.map(m => [m.sid, m]));
    const col = columnsOf(left.open);
    const order = orderNet(left.open, col, { cols: grid.cols, critical: sid => by.get(sid).critical, rank: sid => HEAVY[by.get(sid).state] });
    g.nets.set(goal.id, { left, grid, order, by });
    const lit = g.panel === goal.id && g.step && col.has(g.step) ? around(left.open, g.step) : null;
    const boxes = left.open.map(({ sid }) => {
      const m = by.get(sid);
      const value = durValue(m);
      return `<div class="gn-node st-${m.state}${m.critical ? ' is-critical' : ''}${m.open ? ' is-open' : ''}${lit && !lit.has(sid) ? ' is-off' : ''}${col.get(sid) ? '' : ' is-first'}${grid.w[col.get(sid)] < (col.get(sid) ? 200 : 260) ? ' is-tight' : ''}" style="--w:${grid.w[col.get(sid)]}px" data-node="${esc(sid)}" data-step-open="${goal.id}:${esc(sid)}">
          <div class="gn-in">${m.box}<button type="button" class="goal-line-text" aria-expanded="${m.open}">${esc(m.words)}</button>${value ? `<span class="gn-dur" title="${m.state === 'waiting' ? 'Until' : 'Duration'}">${esc(value)}</span>` : ''}${m.control ? `<span class="gn-ctl">${m.control}</span>` : ''}</div>
        </div>`;
    }).join('');
    const done = !left.done.length ? '' : grid.doneOpen
      ? `<div class="gn-done is-open" data-node="done"><button type="button" class="gn-done-head" data-done-open="${goal.id}" aria-expanded="true"><span class="goal-box st-done" aria-hidden="true">${icon('check')}</span><span>Done</span>${icon('chev')}</button>${left.done.map(sid => `<button type="button" class="gn-done-row${by.get(sid).open ? ' is-open' : ''}" data-done="${esc(sid)}" data-step-open="${goal.id}:${esc(sid)}">${esc(by.get(sid).words)}</button>`).join('')}</div>`
      : `<button type="button" class="gn-done" data-node="done" data-done-open="${goal.id}" aria-expanded="false" aria-label="Done" title="Done"><span class="goal-box st-done" aria-hidden="true">${icon('check')}</span><span class="gn-pips" aria-hidden="true">${pips(left.done)}</span></button>`;
    const finish = plan.timed && left.open.length ? shortSpan(plan.finish_hours) : '';
    const end = `<button type="button" class="gn-end" data-node="goal" data-goal-end="${goal.id}" aria-label="${esc(goal.title)}" title="${esc(goal.title)}">${goalIcon()}${finish ? `<span>${esc(finish)}</span>` : ''}</button>`;
    return `<div class="goal-net-view"><div class="goal-net" data-net="${goal.id}" style="--dw:${grid.doneW}px;--ew:${grid.endW}px"><svg class="gn-edges" aria-hidden="true"></svg>${done}${boxes}${end}</div>${addRow(goal, model)}</div>`;
  }
  // Placed once its boxes have their real heights (every name whole); its arrows are drawn from where the boxes are.
  function placeGoal(view) {
    const id = Number(view.dataset.net), net = g.nets.get(id);
    if (!net) return;
    const el = new Map([...view.querySelectorAll(':scope > [data-node]')].map(n => [n.dataset.node, n]));
    const heights = new Map(net.left.open.map(s => [s.sid, el.get(s.sid).firstElementChild.offsetHeight]));
    const doneEl = el.get('done'), doneH = doneEl ? doneEl.offsetHeight : 0;
    const { at, height, top } = placeNet(net.order, net.grid, heights, { doneH, endH: el.get('goal').offsetHeight });
    const extra = [];
    if (doneEl) {
      at.set('done', { x: 0, y: 0, w: net.grid.doneW, h: doneH });
      const rowY = new Map([...doneEl.querySelectorAll('[data-done]')].map(r => [r.dataset.done, r.offsetTop + r.offsetHeight / 2]));
      for (const s of net.left.open) if (s.fed.length && !s.after.length) {
        if (rowY.size) s.fed.forEach(d => extra.push({ from: 'done', to: s.sid, dy: rowY.get(d) }));
        else extra.push({ from: 'done', to: s.sid, dy: Math.min(top, doneH - 12) });
      }
      if (!net.left.open.length) extra.push({ from: 'done', to: 'goal', dy: Math.min(top, doneH - 12) });
    }
    const shift = uprights(net.order, at, extra);
    // the shut stack is one thing: its paths leave it on one line
    if (!net.grid.doneOpen) extra.forEach(e => shift.set(e.to, 0));
    const lit = view.querySelector('.is-off') ? around(net.left.open, g.step) : null;
    const svg = view.querySelector('.gn-edges');
    const put = pos => {
      for (const [k, n] of el) { const b = pos.get(k); Object.assign(n.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }); }
      const lines = [
        ...extra.map(e => ({ d: hop(pos.get(e.from), pos.get(e.to), shift.get(e.to) || 0, e.dy), cls: `is-fed${lit && !lit.has(e.to) ? ' is-off' : ''}` })),
        ...net.order.routes.map(r => ({
          // a lane an arrow passes through is a straight run across that column
          d: r.keys.slice(1).map((k, i) => hop(pos.get(r.keys[i]), pos.get(k), shift.get(k) || 0) + (k.startsWith('lane:') ? `L${pos.get(k).x + pos.get(k).w} ${pos.get(k).y + pos.get(k).h / 2}` : '')).join(''),
          cls: `${r.critical ? 'is-critical' : ''}${lit && !(lit.has(r.from) && (r.to === 'goal' || lit.has(r.to))) ? ' is-off' : ''}` })),
      ];
      // one stroke for all the lines of a look, so lines that join are no brighter than one; the heavy one on top
      const looks = new Map();
      lines.forEach(l => looks.set(l.cls, (looks.get(l.cls) || '') + l.d));
      svg.innerHTML = [...looks].sort(([a], [b]) => a.includes('is-critical') - b.includes('is-critical')).map(([cls, d]) => `<path class="gn-edge ${cls}" d="${d}"/>`).join('');
    };
    // The boxes go from where they stood to where they stand now, their arrows with them: the panel pushing in, the
    // finished steps opening, a step that finished and left. Nothing else moves them.
    at.set('page', { x: 0, y: 0, w: 0, h: height });
    const was = g.placed.get(id);
    const step = pos => { view.style.height = `${pos.get('page').h}px`; put(pos); g.placed.set(id, pos); };
    const moved = was && [...at].some(([k, b]) => { const a = was.get(k); return a && ['x', 'y', 'w', 'h'].some(f => Math.abs(a[f] - b[f]) > 0.5); });
    if (!moved || matchMedia('(prefers-reduced-motion: reduce)').matches) { step(at); return; }
    for (const [k, n] of el) if (!was.has(k)) n.classList.add('is-new');
    const t0 = performance.now();
    step(between(was, at, 0));
    const tick = () => { if (!view.isConnected) return; const t = Math.min(1, (performance.now() - t0) / MOVE); step(between(was, at, t)); if (t < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  const MOVE = 280;
  // A change to a step (its name, its duration, what it waits on, removing it) is one POST /goals/update with the
  // goal's whole plan; a loop is refused there. A goal whose checklist has no plan yet gets one, step by step.
  function planOf(goal) {
    const acts = ((((goal.project || {}).plan || {}).activities) || []);
    const list = goal.checklist || [];
    if (!acts.length && list.length) return list.map((c, k) => ({ id: stepId(c, k), text: c.text, done: !!c.done, state: c.done ? 'done' : 'todo', after: [], kind: 'read', hours: 1 }));
    return acts.map(a => ({ id: a.id, text: a.text, done: !!a.done,
      state: a.done ? 'done' : (['running', 'yes', 'waiting', 'failed', 'declined'].includes(a.state) ? a.state : 'todo'),
      after: [...(a.after || [])], kind: a.kind === 'step' ? 'read' : a.kind, hours: a.hours, ...(a.skipped ? { skipped: true } : {}),
      ...(a.request_id ? { request_id: a.request_id } : {}) }));
  }
  async function shapePlan(gid, edit) {
    const goal = g.data.goals.find(x => x.id === gid);
    if (!goal) return;
    const plan = planOf(goal);
    if (!plan.length) return;
    edit(plan);
    try {
      const fresh = await post('/goals/update', { id: gid, changes: { checklist: plan } });
      g.data.goals = g.data.goals.map(x => (x.id === gid ? { ...x, ...fresh } : x));
      await refresh();
    } catch (error) { showNotice(`Not changed: ${error.message}`, 'error', 8000); redraw(); }
  }
  const linkStep = (gid, from, to) => shapePlan(gid, plan => { const a = plan.find(x => x.id === to); if (a && !a.after.includes(from)) a.after.push(from); });
  const unlinkStep = (gid, from, to) => shapePlan(gid, plan => { const a = plan.find(x => x.id === to); if (a) a.after = a.after.filter(d => d !== from); });
  const renameStep = (gid, sid, text) => shapePlan(gid, plan => { const a = plan.find(x => x.id === sid); if (a) a.text = text; });
  const timeStep = (gid, sid, hours) => shapePlan(gid, plan => { const a = plan.find(x => x.id === sid); if (a) a.hours = hours; });
  const removeStep = (gid, sid) => shapePlan(gid, plan => {
    const n = plan.findIndex(x => x.id === sid);
    if (n >= 0) plan.splice(n, 1);
    plan.forEach(a => { a.after = a.after.filter(d => d !== sid); });
  });
  // A step opens in the panel beside the goals; the same step again closes it.
  function openStep(key) {
    const [gid, sid] = String(key).split(':');
    const id = Number(gid);
    if (g.panel === id && g.step === sid) closePanel(); else openPanel(id, sid);
  }
  function sizeNames(root) {
    root.querySelectorAll('.gs-name').forEach(ta => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; });
  }

  // After the cards are drawn: each list's lanes drawn beside its rows (and again when the rows move), each drawing's
  // boxes placed, and a fold drawn to open opened with its motion.
  function afterDraw(host) {
    host.querySelectorAll('.goal-rows-view').forEach(view => {
      drawLanes(view);
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => drawLanes(view)); ro.observe(view); }
    });
    host.querySelectorAll('.goal-net').forEach(placeGoal);
    const later = [...host.querySelectorAll('[data-open-key]')].filter(el => !el.classList.contains('is-open'));
    if (later.length) {
      void host.offsetHeight;
      requestAnimationFrame(() => later.forEach(el => { el.classList.add('is-open'); g.seen.add(el.dataset.openKey); }));
    }
  }
  function heldCard(goal) {
    const drive = goal.drive || {};
    const req = drive.held ? g.pending.find(r => Number(r.id) === Number(drive.held.request_id)) : null;
    const cards = ctx.approvalCards && ctx.approvalCards();
    return req && req.card && cards ? `<div class="goal-held acard-list">${cards.html(req, { compact: true })}</div>` : '';
  }
  function goalCard(goal, open) {
    const id = goal.id;
    const ask = (goal.drive || {}).ask;
    const plan = (goal.project || {}).plan || {};
    const model = modelOf(goal);
    // What waits on him stands on the step it is about, in the drawing; only what is about no one step is said above it.
    const onStep = model.some(m => m.state === 'him');
    const blocked = onStep ? '' : ask && ask.kind === 'answer' ? askRows(goal, ask)
      : ask && ask.kind === 'yes' && !(goal.drive && goal.drive.held && g.pending.some(r => Number(r.id) === Number(goal.drive.held.request_id) && r.card)) ? `<div class="goal-line is-blocked is-yes"><span class="goal-box is-stuck" aria-hidden="true">${icon('approvals')}</span><span class="goal-line-text">Your yes</span><a class="goal-act" href="/console/approvals" data-route="approvals">Review</a></div>`
      : goal.status === 'blocked' && goal.blocker ? `<div class="goal-line is-blocked"><span class="goal-box is-stuck" aria-hidden="true">${icon('stuck')}</span><span class="goal-line-text">${esc(plainWords(goal.blocker))}</span><button type="button" class="goal-act" data-card-set="${id}:active">Unblock</button></div>` : '';
    // What is left of it, drawn (networkHTML); as rows where the drawing has no room.
    const left = whatIsLeft(model);
    const depth = Math.max(-1, ...columnsOf(left.open).values()) + 1;
    // The finished steps' names keep their place while a step is open beside the drawing only when there is room for both.
    const fits = doneOpen => gridFor(depth, g.cardW || 0, { done: left.done.length > 0, doneOpen });
    const namesOpen = left.done.length > 0 && g.doneOpen.has(id);
    const grid = !model.length ? null : namesOpen ? fits(true) || (g.panel != null ? fits(false) : null) : fits(false);
    const body = grid ? networkHTML(goal, model, plan, left, grid) : rowsHTML(goal, model, plan, left);
    const title = editing(goal, 'title') ? field(`title:${id}`, goal.title, 'Goal') : `<button type="button" class="goal-title" title="${esc(goal.title)}" data-card-title="${id}">${esc(goal.title)}</button>`;
    const drive = goal.drive || {};
    const headKey = pressKey(id, '');
    const local = g.notStarted.get(headKey);
    const last = drive.running ? null : local ? { state: 'none', line: local.line, at: local.at } : drive.last;
    const headOpen = g.results.has(headKey);
    // Its status only when the goal is not simply under way, as a plain word in a fixed column before the meter: its
    // status (Blocked, Waiting, Paused), or Failed when its last run failed (a press that did not start: Not started);
    // Failed opens that run's line under the header.
    const failed = last && !cutOff(last) && RUN_MARK[last.state];
    let mark = '<span class="goal-st"></span>';
    if (goal.status !== 'active') mark = `<span class="goal-st">${stamp(goal.status)}</span>`;
    else if (failed) mark = `<button type="button" class="goal-st" data-card-result="${headKey}" aria-expanded="${headOpen}"><span class="st" data-tone="bad">${esc(failed.word)}</span></button>`;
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
    const held = onStep ? '' : heldCard(goal);
    return `<section class="goal-card goal-ctl${open === id && !g.step ? ' is-open' : ''}" aria-label="${esc(goal.title)}">
        <header class="title-bar"><span class="tb-icon tone-running">${goalIcon()}</span><h2>${title}</h2><span class="goal-card-meta">${mark}${meter(goal)}</span><span class="goal-work">${work}</span><button type="button" class="goal-more" data-goal-open="${id}" aria-expanded="${open === id && !g.step}" aria-label="Open ${esc(goal.title)}">${icon('chev')}</button></header>
        ${live}${held}
        ${failed ? resultFold(headKey, last, headOpen) : ''}
        <div class="goal-lines">${blocked}${body}</div>
      </section>`;
  }
  function restBand(status, word, mark, goals, open) {
    if (!goals.length) return '';
    const isOpen = g.folds.has(status) || goals.some(x => x.id === open);
    return `<section class="goal-rest${isOpen ? ' is-open' : ''}">
        <h2 class="ln-day"><button type="button" data-goal-fold="${status}" aria-expanded="${isOpen}">${esc(word)}${icon('chev')}</button></h2>
        <div class="goal-rest-body"${isOpen ? '' : ' inert'}><div>${goals.map(goal => `<div class="prep-row goal-rest-row${open === goal.id ? ' is-open' : ''}" role="button" tabindex="0" data-goal-open="${goal.id}" aria-label="${esc(goal.title)}">
          <span class="prep-mark"><span class="prep-logo" aria-hidden="true">${icon(originIcon(goal.set_by))}</span></span>
          <span class="prep-name">${esc(goal.title)}</span>
          <span class="goal-cell-meter">${meter(goal)}</span>
        </div>`).join('')}</div></div>
      </section>`;
  }
  // The goals, and the step that is open beside them.
  function redraw() { renderList(); if (g.step) renderPanel(); }
  function renderList() {
    const host = document.getElementById('goal-list-card');
    if (!host || !g.data) return;
    // What he is typing on a card (a name, a step, an answer) is never drawn over by a refresh (the page looks again
    // while work runs); the cards are drawn again once he leaves the field.
    const focused = document.activeElement;
    if (focused && host.contains(focused) && focused.matches('input, textarea')) { g.stale = true; return; }
    g.stale = false;
    const open = g.panel;
    const all = g.data.goals || [];
    // In the order they were set, so a card never changes place because something on it was changed.
    const live = all.filter(goal => LIVE.has(goal.status)).sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0) || a.id - b.id);
    const known = new Set([...LIVE, ...REST.map(r => r[0])]);
    g.cardW = cardWidth();
    const held = focused && host.contains(focused) && focused.closest('[data-step-open], [data-done-open]');
    host.innerHTML = live.map(goal => goalCard(goal, open)).join('')
      + REST.map(([status, word, mark]) => restBand(status, word, mark, all.filter(goal => goal.status === status || (status === 'dropped' && !known.has(goal.status))), open)).join('');
    afterDraw(host);
    // whoever is on the keyboard stays on the box they were on
    if (held) {
      const key = held.dataset.stepOpen ? `[data-step-open="${held.dataset.stepOpen}"]` : `[data-done-open="${held.dataset.doneOpen}"]`;
      const again = host.querySelector(key);
      const at = again && (again.matches('button') ? again : again.querySelector('.goal-line-text'));
      if (at) at.focus({ preventScroll: true });
    }
    watchWidth(host);
  }
  // The width a goal has: the page's, less the panel's when one is open beside it (its end width, so the drawing is laid
  // out once for a panel that is still pushing in).
  const PANEL = 420 + 20;
  const beside = () => !matchMedia('(max-width: 1280px)').matches;
  function cardWidth() {
    const layout = document.getElementById('goal-layout');
    return layout ? Math.max(0, layout.clientWidth - (g.panel != null && beside() ? PANEL : 0)) : 0;
  }
  // A new width of the window is laid out again once it settles.
  function watchWidth(host) {
    if (g.widthWatch || !window.ResizeObserver) return;
    g.widthWatch = new ResizeObserver(() => {
      clearTimeout(g.resizeT);
      g.resizeT = setTimeout(() => {
        if (Math.abs(cardWidth() - (g.cardW || 0)) > 1 && ctx.state.activeView === 'goals') renderList();
      }, 160);
    });
    g.widthWatch.observe(host);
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
    const open = g.folds.has('heartbeat');
    card.innerHTML = `<section class="goal-rest${open ? ' is-open' : ''}">
      <h2 class="ln-day"><button type="button" data-goal-fold="heartbeat" aria-expanded="${open}">Heartbeat${icon('chev')}</button></h2>
      <div class="goal-rest-body"${open ? '' : ' inert'}><div>${beat.last_at ? `<div class="prep-set"><span class="prep-set-name">Last</span><div class="prep-set-value"><time>${esc(relTime(beat.last_at))}</time></div></div>` : ''}${SETTING_ORDER.map(name => {
        const value = s[name];
        const control = typeof value === 'boolean'
          ? `<button type="button" class="prep-switch${value ? ' is-on' : ''}" role="switch" aria-checked="${!!value}" aria-label="${esc(SETTING_NAMES[name])}" data-goal-switch="${name}"${g.busy.has(name) ? ' disabled' : ''}><i></i><span>${settingText(name, value)}</span></button>`
          : g.editing === `set:${name}`
            ? `<form class="prep-edit" data-goal-save="set:${name}"><input type="number" name="v" value="${esc(value)}" min="0" step="1" aria-label="${esc(SETTING_NAMES[name])}" required>${SETTING_UNITS[name] ? `<span class="prep-unit">${SETTING_UNITS[name]}</span>` : ''}</form>`
            : `<button type="button" class="prep-value" data-goal-edit="set:${name}" aria-label="${esc(SETTING_NAMES[name])}: ${esc(settingText(name, value))}">${esc(settingText(name, value))}</button>`;
        return `<div class="prep-set"><span class="prep-set-name">${esc(SETTING_NAMES[name])}</span><div class="prep-set-value">${control}</div></div>`;
      }).join('')}</div></div></section>`;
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
  function openPanel(id, sid = '') {
    g.panel = id; g.step = sid; g.picking = ''; g.removing = ''; g.editing = ''; g.choosing = false; g.rhythm = null;
    const { layout, side } = parts();
    renderPanel();
    if (!sid) loadTalk(id);
    // the goals are laid out for the room they will have first, so the drawing and the panel set off together
    renderList();
    layout.classList.add('is-open'); side.setAttribute('aria-hidden', 'false');
    if (!beside()) document.getElementById('goals').scrollIntoView({ block: 'start' });
    refitAfterPush();
    sizeNames(document.getElementById('goal-side-body'));
  }
  // The panel pushes the cards narrower over its animation: once it settles, the cards are drawn again so every name
  // is fitted to its new width on a whole word.
  function refitAfterPush() { clearTimeout(g.refit); g.refit = setTimeout(() => renderList(), 380); }
  function closePanel() {
    const { layout, side } = parts();
    g.panel = null; g.step = ''; g.editing = ''; g.choosing = false; g.rhythm = null;
    clearTimeout(g.talkTimer);
    renderList();
    layout.classList.remove('is-open'); side.setAttribute('aria-hidden', 'true');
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
  // How often Blatbot works on it: the value in his words; a click opens the four choices under it, in place (animated),
  // and a choice is saved at once (POST /goals/update, cadence_hours) and shown before the page looks again.
  function rhythmControl(goal) {
    const open = g.rhythm === goal.id;
    const hours = Number(goal.cadence_s || 0) / 3600;
    const choices = RHYTHMS.map(([h, word]) => {
      const on = Math.abs(h - hours) < 1e-6;
      return `<button type="button" class="gr-choice${on ? ' is-on' : ''}" data-rhythm="${h}" aria-pressed="${on}"${open ? '' : ' tabindex="-1"'}><span>${esc(word)}</span>${on ? icon('check') : '<i></i>'}</button>`;
    }).join('');
    return `<div class="gr-rhythm"><button type="button" class="prep-value gr-value" data-rhythm-open="${goal.id}" aria-expanded="${open}">${esc(rhythmWords(goal.cadence_s))}</button>
      <div class="gr-fold${open ? ' is-open' : ''}" data-rhythm-fold="${goal.id}"><div><div class="gr-list" role="group" aria-label="How often">${choices}</div></div></div></div>`;
  }
  function toggleRhythm(id) {
    g.rhythm = g.rhythm === id ? null : id;
    const fold = document.querySelector(`#goal-side-body [data-rhythm-fold="${id}"]`);
    if (!fold) { renderPanel(); return; }
    const on = g.rhythm === id;
    fold.classList.toggle('is-open', on);
    fold.querySelectorAll('button').forEach(b => { if (on) b.removeAttribute('tabindex'); else b.setAttribute('tabindex', '-1'); });
    const btn = document.querySelector(`#goal-side-body [data-rhythm-open="${id}"]`);
    if (btn) btn.setAttribute('aria-expanded', String(on));
  }
  async function setRhythm(id, hours) {
    const goal = g.data.goals.find(x => x.id === id);
    if (!goal) return;
    const before = goal.cadence_s;
    const value = document.querySelector(`#goal-side-body [data-rhythm-open="${id}"]`);
    // shown at once: the value takes the choice's words while the list folds away
    goal.cadence_s = hours * 3600;
    if (value) value.textContent = rhythmWords(goal.cadence_s);
    document.querySelectorAll(`#goal-side-body [data-rhythm-fold="${id}"] .gr-choice`).forEach(b => {
      const on = Number(b.dataset.rhythm) === hours;
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `<span>${esc(b.textContent)}</span>${on ? icon('check') : '<i></i>'}`;
    });
    toggleRhythm(id);
    if (Math.abs(before / 3600 - hours) < 1e-6) return;
    try {
      const fresh = await post('/goals/update', { id, changes: { cadence_hours: hours } });
      g.data.goals = g.data.goals.map(x => (x.id === id ? { ...x, ...(fresh && typeof fresh === 'object' && fresh.id ? fresh : {}), cadence_s: (fresh && fresh.cadence_s) || hours * 3600 } : x));
      await refresh();
    } catch (error) {
      goal.cadence_s = before; renderPanel();
      showNotice(`Not changed: ${error.message}`, 'error', 8000);
    }
  }
  // The goal's runs as rows: when at the right, the step as the subject, what it came to as the one status word, a
  // muted preview of its line. A row opens in place to its whole line and the real things it made, each a link with
  // its product's own mark (a pull request on GitHub, a draft in Gmail, a document in Drive).
  function madeRow(m) {
    const logo = logoFor(madeMark(m.link));
    const mark = logo ? `<img class="gh-logo" src="${esc(logo)}" alt="" aria-hidden="true">` : icon(MADE_ICON[m.kind] || 'external');
    const inner = `${mark}<span class="goal-line-text">${esc(m.title || m.name)}</span>`;
    return /^https?:\/\//.test(m.link || '')
      ? `<a class="gh-made" href="${esc(m.link)}" target="_blank" rel="noopener" title="${esc(m.title || m.name)}">${inner}</a>`
      : `<span class="gh-made" title="${esc(m.title || m.name)}">${inner}</span>`;
  }
  // What resolves a run that waits on him or failed: Review (the write it holds, on Approvals), or Retry on the newest
  // run when it failed (the same press as Run on the card, for its step or the whole goal).
  function runAction(goal, run, r, n) {
    if (run.state === 'yes') return '<a class="goal-act gh-act" href="/console/approvals" data-route="approvals">Review</a>';
    if (run.state !== 'failed' || n !== 0 || (goal.drive || {}).running) return '';
    const list = goal.checklist || [];
    const k = run.step ? list.findIndex(c => !c.done && plainWords(c.text).replace(/\s+/g, ' ').trim() === r.subject) : -1;
    if (run.step && k < 0) return '';
    const key = pressKey(goal.id, k >= 0 ? stepId(list[k], k) : '');
    return `<button type="button" class="gs-btn gh-act" data-card-fire="${key}" data-action="run" aria-label="Retry ${esc(r.subject)}">${icon('refresh')}<span>Retry</span></button>`;
  }
  function historyRows(goal) {
    return ((goal.drive || {}).runs || []).map((run, n) => {
      const r = runRow(run);
      const key = `h:${goal.id}:${Math.round(r.at)}:${n}`;
      const open = g.results.has(key);
      const act = runAction(goal, run, r, n);
      const more = r.preview || r.made.length || run.step || act;
      const head = `<span class="gh-what"><b class="goal-line-text">${esc(r.subject)}</b>${r.preview ? `<span class="goal-line-text">${esc(r.preview)}</span>` : ''}</span><span class="gh-st"><span class="st" data-tone="${r.tone}">${esc(r.word)}</span></span><span class="gh-when">${esc(r.at ? relTime(r.at) : '')}</span>`;
      const row = more
        ? `<button type="button" class="gh-row" data-history="${key}" aria-expanded="${open}">${head}</button>`
        : `<div class="gh-row">${head}</div>`;
      const fold = more ? `<div class="gh-fold${open ? ' is-open' : ''}" data-history-fold="${key}"><div><div class="gh-in">${run.step ? `<b class="gh-step">${esc(r.subject)}</b>` : ''}${r.preview ? `<p>${esc(r.preview)}</p>` : ''}${r.made.length ? `<div class="gh-made-list">${r.made.map(madeRow).join('')}</div>` : ''}${act ? `<div class="gh-acts">${act}</div>` : ''}</div></div></div>` : '';
      return row + fold;
    }).join('');
  }
  function panelHTML(goal) {
    const m = goal.metric || {};
    const statusControl = g.choosing
      ? `<div class="goal-choices">${CHOOSABLE.map(s => `<button type="button" class="goal-choice${s === goal.status ? ' is-on' : ''}" data-goal-status="${s}">${stamp(s)}</button>`).join('')}</div>`
      : `<button type="button" class="goal-status-btn" data-goal-choose aria-label="Status: ${esc((STATUS[goal.status] || {}).word || goal.status)}">${stamp(goal.status)}</button>`;
    const target = editable('target', m.target == null ? '–' : `${num(m.target)}${m.unit ? ` ${m.unit}` : ''}`,
      `<input type="number" name="v" value="${esc(m.target ?? '')}" step="any" aria-label="Target">`);
    const dueEdit = editable('due', due(goal.due_at), `<input type="date" name="v" value="${goal.due_at ? new Date(goal.due_at * 1000).toISOString().slice(0, 10) : ''}" aria-label="Due">`);
    const runs = historyRows(goal);
    return `<header class="prep-side-head"><span class="prep-logo" aria-hidden="true">${goalIcon()}</span><div><h2>${esc(goal.title)}</h2><span class="prep-sub">${esc(goal.kind)}</span></div><button type="button" class="prep-close" data-goal-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>
      <div class="prep-side-scroll">
        ${talkBlock(goal)}
        ${goal.outcome ? `<blockquote class="prep-quote">${esc(goal.outcome)}</blockquote>` : ''}
        <section class="prep-block">
          ${kv('Status', statusControl)}
          ${goal.blocker ? kv('Blocker', `<b class="goal-blocker">${esc(goal.blocker)}</b>`) : ''}
          ${m.name ? kv('Metric', `<b>${esc(m.name)}</b>`) : ''}
          ${m.current != null ? kv('Now', `<b>${esc(`${num(m.current)}${m.unit ? ` ${m.unit}` : ''}`)}</b>`) : ''}
          ${m.target != null ? kv('Target', target) : ''}
          ${goal.due_at ? kv('Due', dueEdit) : ''}
          ${goal.cadence_s ? kv('How often', rhythmControl(goal)) : ''}
          ${goal.check ? kv('Check', `<b>${esc(goal.check)}</b>`) : ''}
          ${goal.next_check_at ? kv('Next check', `<b>${esc(formatTime(goal.next_check_at))}</b>`) : ''}
        </section>
        ${spark(goal.events || [], m) ? `<section class="prep-block"><h3>Progress</h3>${spark(goal.events || [], m)}</section>` : ''}
        ${runs ? `<section class="prep-block gh-block"><h3>History</h3><div class="gh-rows">${runs}</div></section>` : ''}
        ${(goal.notes || []).length ? `<details class="prep-notes"><summary>Notes</summary>${goal.notes.map(n => `<p class="prep-plain">${esc(n.text)}</p>`).join('')}</details>` : ''}
      </div>`;
  }
  function renderPanel() {
    const { body } = parts();
    if (!body || !g.data || g.panel == null) return;
    const goal = g.data.goals.find(x => x.id === g.panel);
    if (g.step) {
      // what he is typing about a step is never drawn over by a refresh; it is drawn again once he leaves the field
      const at = document.activeElement;
      if (at && body.contains(at) && at.matches('input, textarea') && body.dataset.step === `${g.panel}:${g.step}`) { g.sideStale = true; return; }
      const model = goal ? modelOf(goal) : [], m = model.find(x => x.sid === g.step);
      if (!m) { closePanel(); return; }
      const asks = String(((goal.drive || {}).ask || {}).request_id || '');
      const typed = body.dataset.step === `${g.panel}:${g.step}` && body.dataset.ask === asks ? (body.querySelector('.goal-answer-field input') || {}).value : '';
      const held = body.querySelector('.prep-side-scroll');
      const top = held && body.dataset.step === `${g.panel}:${g.step}` ? held.scrollTop : 0;
      g.sideStale = false;
      body.dataset.ask = asks;
      body.dataset.step = `${g.panel}:${g.step}`;
      body.innerHTML = stepOpen(goal, m, model);
      const answer = body.querySelector('.goal-answer-field input');
      if (typed && answer && !answer.value) answer.value = typed;
      body.querySelector('.prep-side-scroll').scrollTop = top;
      sizeNames(body);
      return;
    }
    delete body.dataset.step;
    // a refresh keeps the message he is typing, where he was in the panel, and the conversation's place
    const input = body.querySelector('.goal-say input');
    const keep = input && input.closest('[data-talk]') && Number(input.closest('[data-talk]').dataset.talk) === g.panel
      ? { v: input.value, f: document.activeElement === input, at: input.selectionStart } : null;
    const scroll = body.querySelector('.prep-side-scroll');
    const top = scroll ? scroll.scrollTop : 0;
    body.innerHTML = goal ? panelHTML(goal) : '';
    const again = body.querySelector('.goal-say input');
    if (keep && again) { again.value = keep.v; if (keep.f) { again.focus(); again.setSelectionRange(keep.at, keep.at); } }
    const scroll2 = body.querySelector('.prep-side-scroll');
    if (scroll2) scroll2.scrollTop = top;
    const list = body.querySelector('.goal-msgs');
    if (list) list.scrollTop = list.scrollHeight;
    focusEditor(body);
    dropCutPreviews(body);
  }
  // A history row's preview that has no room for even its first whole word (or only a small joining word) is left
  // out rather than shown cut; the page's fit (fitWords) has ended every other one on a whole word by then.
  function dropCutPreviews(body) {
    requestAnimationFrame(() => requestAnimationFrame(() => body.querySelectorAll('.gh-what > span').forEach(el => {
      const text = el.textContent.trim();
      if (el.scrollWidth > el.clientWidth + 1 || /^(?:the|a|an|to|of|for|in|on|and|or|but|with|is|it)$/i.test(text)) el.style.display = 'none';
    })));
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
      g.addText = '';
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
    redraw();
    try { await post('/goals/fire', { goal_id: id, step: sid, text, press, action }); }
    catch (error) { g.pressing.delete(key); redraw(); showNotice(`Not started: ${error.message}`, 'error', 8000); return; }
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

  // A box is as tall as its name; the names are measured again once the page's own typeface is in.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (g.data && ctx.state.activeView === 'goals') renderList(); });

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
    const rh = t.closest('[data-rhythm-open]');
    if (rh) { toggleRhythm(Number(rh.dataset.rhythmOpen)); return; }
    const pick = t.closest('[data-rhythm]');
    if (pick) { if (g.panel != null && g.rhythm === g.panel) setRhythm(g.panel, Number(pick.dataset.rhythm)); return; }
    const hist = t.closest('[data-history]');
    if (hist) {
      const key = hist.dataset.history, on = !g.results.has(key);
      if (on) g.results.add(key); else g.results.delete(key);
      hist.setAttribute('aria-expanded', String(on));
      const fold = document.querySelector(`#goal-side-body [data-history-fold="${key}"]`);
      if (fold) fold.classList.toggle('is-open', on);
      return;
    }
    const st = t.closest('[data-goal-status]');
    if (st) { g.choosing = false; change(g.panel, { status: st.dataset.goalStatus }); return; }
    const hit = sel => { const el = t.closest(sel); return el ? el : null; };
    const pair = text => { const [a, b] = String(text).split(':'); return [Number(a), b]; };
    const steps = id => ((g.data.goals.find(x => x.id === id) || {}).checklist || []).map(c => ({ ...c }));
    let el;
    if ((el = hit('[data-card-fire]'))) { if (!el.disabled) { el.disabled = true; fire(el.dataset.cardFire, el.dataset.action || 'run'); } return; }
    if ((el = hit('[data-card-result]'))) { toggleResult(el.dataset.cardResult, el); return; }
    if ((el = hit('[data-unlink]'))) { const [gid, rest] = el.dataset.unlink.split(':'); const [from, to] = rest.split('>'); el.disabled = true; unlinkStep(Number(gid), from, to); return; }
    if ((el = hit('[data-link]'))) { const [gid, rest] = el.dataset.link.split(':'); const [from, to] = rest.split('>'); el.disabled = true; g.picking = ''; linkStep(Number(gid), from, to); return; }
    if ((el = hit('[data-step-pick]'))) {
      const key = el.dataset.stepPick; g.picking = g.picking === key ? '' : key;
      el.setAttribute('aria-expanded', String(g.picking === key));
      document.querySelectorAll('#goal-side-body [data-pick-fold]').forEach(f => {
        const on = f.dataset.pickFold === g.picking;
        f.classList.toggle('is-open', on);
        f.querySelectorAll('button').forEach(b => { if (on) b.removeAttribute('tabindex'); else b.setAttribute('tabindex', '-1'); });
      });
      return;
    }
    if ((el = hit('[data-step-remove]'))) {
      const key = el.dataset.stepRemove;
      if (g.removing !== key) { g.removing = key; el.classList.add('is-sure'); el.textContent = 'Remove?'; return; }
      const [gid, sid] = key.split(':'); g.removing = ''; el.disabled = true; closePanel();
      removeStep(Number(gid), sid); return;
    }
    if ((el = hit('[data-add-after]'))) {
      const [gid, sid] = el.dataset.addAfter.split(':'); const set = g.addAfter.get(Number(gid)) || new Set();
      if (set.has(sid)) set.delete(sid); else set.add(sid);
      g.addAfter.set(Number(gid), set);
      const on = set.has(sid); el.classList.toggle('is-on', on); el.setAttribute('aria-pressed', String(on));
      return;
    }
    if ((el = hit('[data-add-cancel]'))) { closeAdd(Number(el.dataset.addCancel)); return; }
    if ((el = hit('[data-add-save]'))) { const form = document.querySelector(`#goal-list-card [data-card-save="add:${el.dataset.addSave}"]`); if (form) saveCardField(form.dataset.cardSave, form.querySelector('input').value); return; }
    if ((el = hit('[data-card-pick]'))) {
      const [gid, n] = pair(el.dataset.cardPick);
      const ask = ((g.data.goals.find(x => x.id === gid) || {}).drive || {}).ask;
      if (!el.disabled && ask) answerAsk(gid, (ask.choices || [])[Number(n)]);
      return;
    }
    if ((el = hit('[data-card-toggle]'))) {
      const [id, k] = pair(el.dataset.cardToggle);
      const list = steps(id); list[Number(k)].done = !list[Number(k)].done;
      setCard(null); saveSteps(id, list); if (g.step) renderPanel(); return;
    }
    if ((el = hit('[data-card-add]'))) { const id = Number(el.dataset.cardAdd); setCard({ id, kind: 'add' }); return; }
    if ((el = hit('[data-card-title]'))) { setCard({ id: Number(el.dataset.cardTitle), kind: 'title' }); return; }
    if ((el = hit('[data-card-set]'))) { const [id, status] = pair(el.dataset.cardSet); setCard(null); change(id, { status }); return; }
    if (t.closest('.goal-edit, .gs-fold, a')) return;
    if ((el = hit('[data-done-open]'))) {
      const id = Number(el.dataset.doneOpen), shown = el.getAttribute('aria-expanded') === 'true' || !!el.querySelector('[aria-expanded="true"]');
      if (shown) g.doneOpen.delete(id); else g.doneOpen.add(id);
      renderList();
      // no room for the names beside an opened step: the step gives way to them
      if (!shown && g.panel != null && !document.querySelector(`#goal-list-card [data-done-open="${id}"][aria-expanded="true"], #goal-list-card [data-done-open="${id}"] [aria-expanded="true"]`)) closePanel();
      return;
    }
    if ((el = hit('[data-step-open]'))) { openStep(el.dataset.stepOpen); return; }
    if ((el = hit('[data-goal-end]'))) { const id = Number(el.dataset.goalEnd); if (g.panel === id && !g.step) closePanel(); else openPanel(id); return; }
    const fold = t.closest('[data-goal-fold]');
    if (fold) {
      const key = fold.dataset.goalFold, card = fold.closest('.goal-rest');
      if (g.folds.has(key)) g.folds.delete(key); else g.folds.add(key);
      const on = g.folds.has(key);
      card.classList.toggle('is-open', on); fold.setAttribute('aria-expanded', String(on));
      card.querySelector('.goal-rest-body').inert = !on;
      return;
    }
    const row = t.closest('[data-goal-open]');
    if (row) { const id = Number(row.dataset.goalOpen); if (g.panel === id && !g.step) closePanel(); else openPanel(id); return; }
    if (t.closest('[data-goal-close]')) closePanel();
  });
  document.addEventListener('keydown', event => {
    const row = event.target.closest && (event.target.matches('[data-goal-fold]') ? event.target : event.target.closest('[data-goal-open]'));
    if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); return; }
    // an opened step's name: Enter keeps it, Escape puts it back as it was
    const name = event.target.closest && event.target.closest('[data-step-name]');
    if (name && event.key === 'Enter') { event.preventDefault(); name.blur(); return; }
    if (name && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); name.value = name.defaultValue; name.blur(); return; }
    const hours = event.target.closest && event.target.closest('[data-step-hours]');
    if (hours && event.key === 'Enter') { event.preventDefault(); hours.blur(); return; }
    if (hours && event.key === 'Escape') { event.preventDefault(); hours.value = hours.defaultValue; hours.blur(); return; }
    if (event.key === 'Escape' && ctx.state.activeView === 'goals' && g.card) { event.preventDefault(); if (g.card.kind === 'add') closeAdd(g.card.id); else setCard(null); return; }
    if (event.key === 'Escape' && ctx.state.activeView === 'goals' && g.rhythm != null) { event.preventDefault(); toggleRhythm(g.rhythm); return; }
    if (event.key === 'Escape' && ctx.state.activeView === 'goals') {
      if (g.editing || g.choosing) { g.editing = ''; g.choosing = false; renderSettings(); renderPanel(); }
      else if (g.panel != null) closePanel();
    }
  });
  document.addEventListener('submit', event => {
    const sayForm = event.target.closest && event.target.closest('[data-card-say]');
    if (sayForm) { event.preventDefault(); say(Number(sayForm.dataset.cardSay), sayForm); return; }
    const answerForm = event.target.closest && event.target.closest('[data-goal-answer]');
    if (answerForm) { event.preventDefault(); answerAsk(Number(answerForm.dataset.goalAnswer), answerForm.elements.v.value); return; }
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
  });
  document.addEventListener('focusout', event => {
    // an opened step's name or duration is kept when he leaves it, if it changed
    const name = event.target.closest && event.target.closest('[data-step-name]');
    if (name) {
      const v = String(name.value || '').replace(/\s+/g, ' ').trim();
      const [gid, sid] = name.dataset.stepName.split(':');
      if (v && v !== name.defaultValue.replace(/\s+/g, ' ').trim()) { name.defaultValue = v; renameStep(Number(gid), sid, v); }
      else { name.value = name.defaultValue; settleSoon(); }
      return;
    }
    const hours = event.target.closest && event.target.closest('[data-step-hours]');
    if (hours) {
      const [gid, sid] = hours.dataset.stepHours.split(':');
      const v = Number(hours.value);
      if (hours.value !== '' && v >= 0 && hours.value !== hours.defaultValue) { hours.defaultValue = hours.value; timeStep(Number(gid), sid, v); }
      else settleSoon();
      return;
    }
    if (event.target.closest && event.target.closest('#goals-content, #goal-side-body') && event.target.matches('input, textarea')) settleSoon();
    const cardForm = event.target.closest && event.target.closest('[data-card-save]');
    if (cardForm) {
      // A new step is added by Enter or its Add button (its predecessors are picked under it), never by leaving it.
      if (String(cardForm.dataset.cardSave).startsWith('add:')) return;
      const key = cardForm.dataset.cardSave, value = cardForm.querySelector('input').value;
      setTimeout(() => { if (g.card && document.body.contains(cardForm)) saveCardField(key, value); }, 0);
      return;
    }
    const form = event.target.closest && event.target.closest('[data-goal-save]');
    if (form && g.editing && !form.contains(event.relatedTarget)) setTimeout(() => { if (g.editing) { g.editing = ''; renderSettings(); renderPanel(); } }, 150);
  });

  document.addEventListener('input', event => {
    const name = event.target.closest && event.target.closest('[data-step-name]');
    if (name) { name.style.height = 'auto'; name.style.height = `${name.scrollHeight}px`; }
    const add = event.target.closest && event.target.closest('[data-card-save^="add:"]');
    if (add) g.addText = event.target.value;
  });
  // A refresh held back while he typed is drawn once he has left the field. It waits for a press that is under way (leaving a field by pressing a
  // button is one gesture: drawing in the middle of it would take the button from under the press).
  let pressed = false, settling = false;
  function settle() { settling = false; if (g.stale) renderList(); if (g.sideStale && g.step) renderPanel(); }
  function settleSoon() { settling = true; setTimeout(() => { if (settling && !pressed) settle(); }, 0); }
  // focus leaves a field on mousedown, and the click comes with mouseup
  document.addEventListener('mousedown', () => { pressed = true; }, true);
  document.addEventListener('mouseup', () => { pressed = false; if (settling) setTimeout(() => { if (settling && !pressed) settle(); }, 0); }, true);
  // Adding a step closes with its motion, then the row is drawn as Add step again.
  function closeAdd(id) {
    const fold = document.querySelector(`#goal-list-card [data-open-key="add:${id}"]`);
    if (fold) fold.classList.remove('is-open');
    g.seen.delete(`add:${id}`); g.addAfter.delete(id); g.addText = '';
    setTimeout(() => { if (g.card && g.card.kind === 'add' && g.card.id === id) { document.activeElement && document.activeElement.blur && document.activeElement.blur(); setCard(null); } }, fold ? 260 : 0);
  }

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
