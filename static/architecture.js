// The Overview's architecture diagram: what the bot is made of and how work moves through it.
// Every part is a node in the same lit-circuit style as before (matte card, icon tile, title, a
// value, chips or marks), and work flows along the same gradient edges with moving dots.
//
// The parts come from the gateway, not from this file, wherever the gateway already lists them:
// surfaces from the bot's contact lines (/instances), watched sources from feed health
// (/prepared), tools from the connection registry (/connections), timers, goals, dreams, roles,
// learned notes, workstreams and the notify switches from their own reads. The decide step, the
// run engines and the memory layers come from /architecture when the gateway serves it; until it
// does, ARCHITECTURE below describes them. So a new connection, source, surface, graph node or
// notify topic is drawn on the next page load with no change here.
//
// Work does not end in the Outbox. A run does the work, an action that needs his yes waits in
// Asks, and the action performed produces a result (Results: a merge, a draft, an email or a
// message sent, a calendar change, a file, a record changed, an agent started, coursework
// submitted, or an answer). The result is recorded on the task (Memory) and only then is someone
// told (Outbox). The Results node is drawn from /results (gate/results.py on the gateway): one
// mark per kind of result that occurred today, a kind it names that this file does not know gets
// a mark too; until the gateway serves it, the built-in kinds below are drawn with no counts.
//
// At rest a node shows its name, a value and marks; a click opens its parts below the diagram
// (each part's name and state) with the way to its page. Every mark is its own button: a click
// opens its node the same way with that part picked, and the pick shows what the part is (its
// name, its values and state, for a decide step what it does and what does it, for a kind every
// connection or source of that kind). A chip that names a set with its own page leads there.
// Loaded by console.js.

// The built-in description: every node, where it sits, where it leads, and the parts the gateway
// cannot yet list. Coordinates are in the 1240 x 712 viewBox the diagram is drawn in.
export const ARCHITECTURE = {
  // Each node sits in a column (A to E, left to right) and a row (0 to 3, top to bottom). Rows are
  // top-aligned; a node grows downward when its marks wrap, and the rows below move down with it.
  nodes: [
    { id: 'timers', title: 'Timers', icon: 'timers', route: 'timers', col: 'A', row: 0 },
    { id: 'surfaces', title: 'Surfaces', icon: 'people', route: 'people', col: 'A', row: 1, showMarks: true },
    { id: 'sources', title: 'Watched sources', icon: 'external', route: 'proactive', col: 'A', row: 2, showMarks: true },
    { id: 'dream', title: 'Dream', icon: 'dream', route: 'memory', col: 'B', row: 0 },
    { id: 'inbox', title: 'Event inbox', icon: 'inbox', route: 'inbox', col: 'B', row: 1 },
    { id: 'decide', title: 'Decide', icon: 'split', route: 'settings', col: 'C', row: 1, showMarks: true },
    { id: 'goals', title: 'Goals', icon: 'goal', route: 'goals', col: 'C', row: 2 },
    { id: 'tools', title: 'Tools', icon: 'plug', route: 'connections', col: 'C', row: 3, showMarks: true },
    { id: 'memory', title: 'Memory', icon: 'memory', route: 'memory', col: 'D', row: 0, showMarks: true },
    { id: 'runs', title: 'Runs and sessions', icon: 'runs', route: 'runs', col: 'D', row: 1, core: true },
    { id: 'permissions', title: 'Permissions', icon: 'permissions', route: 'permissions', col: 'D', row: 2 },
    { id: 'speaking', title: 'Speaking', icon: 'bell', route: 'settings', col: 'D', row: 3 },
    { id: 'results', title: 'Results', icon: 'done', route: 'runs', col: 'E', row: 1, showMarks: true },
    { id: 'asks', title: 'Asks', icon: 'approvals', route: 'approvals', col: 'E', row: 2 },
    { id: 'outbox', title: 'Outbox', icon: 'outbox', route: 'outbox', col: 'E', row: 3 },
  ],
  // [id, from, to, seconds for one dot to travel it (0: a quiet edge, no dot), both ways]. The
  // path is worked out from where the two nodes sit (edgePath below).
  edges: [
    ['e-timers', 'timers', 'inbox', 2.8],
    ['e-surfaces', 'surfaces', 'inbox', 2.8],
    ['e-sources', 'sources', 'inbox', 2.8],
    ['e-decide', 'inbox', 'decide', 2.4],
    ['e-run', 'decide', 'runs', 2.4],
    ['e-recall', 'memory', 'decide', 0],
    ['e-memory', 'memory', 'runs', 0, true],
    ['e-dream', 'dream', 'memory', 4.2],
    ['e-goals', 'goals', 'inbox', 3.2],      // a goal's work enters as a goal event, like a timer's
    ['e-perm', 'runs', 'permissions', 0],
    ['e-tools', 'permissions', 'tools', 0],
    ['e-held', 'permissions', 'asks', 2.4],
    // The work's result: a run's own, or the action his yes performs; recorded, then told.
    ['e-result', 'runs', 'results', 2.4],
    ['e-yes', 'asks', 'results', 2.4],
    ['e-record', 'results', 'memory', 3.2],
    ['e-tell', 'results', 'outbox', 2.4],
    ['e-speak', 'speaking', 'outbox', 0],
    ['e-settimer', 'runs', 'timers', 6],
    ['e-deliver', 'outbox', 'surfaces', 6],
  ],
  // The parts a node is made of when the gateway does not list them itself.
  parts: {
    surfaces: [['telegram', 'Telegram'], ['imessage', 'iMessage'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['voice', 'Voice'], ['email', 'Email'], ['console', 'Console']],
    decide: [['pick_task', 'Pick task'], ['judge_action', 'Judge action'], ['judge_actionable', 'Judge actionable'], ['join_judgments', 'Join judgments'],
      ['write_reply', 'Write reply'], ['attach_task', 'Attach task'], ['build_request', 'Build request'], ['judge_request', 'Judge request'],
      ['inherit_scopes', 'Inherit scopes'], ['record_event', 'Record event'], ['finalize', 'Finalize'], ['workstream_sort', 'Workstream sort']],
    runs: [['executor', 'Claude Code'], ['coding_agents', 'Coding agents'], ['dev_work', 'Dev work'], ['file_worker', 'File worker'], ['build_proof', 'Build proof']],
    memory: [['task_ledger', 'Task ledger'], ['brain_graph', 'Brain graph'], ['notes_vault', 'Notes vault'], ['saved_texts', 'Saved texts'],
      ['learned_notes', 'Learned notes'], ['owner_context', 'Owner context']],
    speaking: [['NOTIFY_GOALS', 'Goals'], ['NOTIFY_PEOPLE', 'People'], ['NOTIFY_FEEDS', 'Feeds'], ['NOTIFY_EXPIRED', 'Expired'],
      ['NOTIFY_SUGGESTIONS', 'Suggestions'], ['NOTIFY_PROGRESS', 'Progress'], ['NOTIFY_OTHERS', 'Others']],
    sources: [['webhooks', 'Webhooks']],
  },
  // The kinds of result (gate/results.py KINDS): key, name, mark. The first eleven are drawn while
  // the gateway does not serve /results; a kind the gateway serves that is not here is drawn with
  // the gateway's name and the plain done mark.
  results: [['merged', 'Pull request merged', 'merge'], ['code', 'Code changed', 'code'], ['draft', 'Draft saved', 'edit'],
    ['email', 'Email sent', 'mail'], ['message', 'Message sent', 'send'], ['calendar', 'Calendar change', 'calendar'],
    ['file', 'File made', 'files'], ['record', 'Record changed', 'list'], ['agent', 'Agent started', 'terminal'],
    ['coursework', 'Coursework submitted', 'check'], ['answer', 'Answer', 'bubble'],
    ['other', 'Other', 'plug'], ['nothing', 'Nothing came of it', 'more'], ['failed', 'Failed', 'stuck']],
};
const BUILT_IN_RESULTS = 11;

// The grid: column x and width, node heights, and how marks wrap inside a node.
const COLS = { A: [20, 224], B: [284, 196], C: [520, 196], D: [756, 216], E: [1012, 208] };
const NODE_H = 120, CORE_H = 152, MARK_ROW = 26, ROW_GAP = 40, TOP = 30, FLOW_Y = 70;
const VIEW_W = 1240;
// How many 19px marks fit on one line of a node `w` wide (29px apart, 18px in from the left).
const marksPerRow = w => Math.max(1, Math.floor((w - 32 + 10) / 29));
// For the sets that grow one connection at a time (Tools, Watched sources): one mark per kind
// (each distinct icon once, in the order first met), lit when any part of that kind is live.
// The count lives in the value; the opened node lists every part by name.
function kindMarks(parts) {
  const kinds = [];
  for (const p of parts) {
    let k = kinds.find(x => x.icon === p.icon);
    if (!k) kinds.push(k = { key: `kind:${p.icon}`, icon: p.icon, names: [], members: [], state: 'off' });
    k.names.push(p.name);
    k.members.push(p);
    if (p.state === 'live' || p.state === 'on') k.state = 'live';
  }
  return kinds.map(k => ({ ...k, name: KIND_WORD[k.icon] || (k.icon[0].toUpperCase() + k.icon.slice(1)), kind: true }));
}
// The name of a kind of connection or source, from the line icon it is drawn with.
const KIND_WORD = { mail: 'Mail', calendar: 'Calendar', school: 'Coursework', chat: 'Chat', permissions: 'Sign-in', notes: 'Notes',
  memory: 'Memory', chart: 'Data', code: 'Code', files: 'Files', people: 'People', web: 'Web', plug: 'Other', inbox: 'Webhooks',
  image: 'Images', terminal: 'Terminal', graph: 'Graph', dream: 'Dream' };

// Where every node sits once its marks have wrapped: each row as tall as its tallest node, every
// node in it that tall, the next row ROW_GAP below it.
function place(m) {
  const rowH = [];
  for (const node of Object.values(m)) {
    const [, w] = COLS[node.col];
    const lines = node.showMarks ? Math.max(1, Math.ceil((node.marks || []).length / marksPerRow(w))) : 1;
    node.h = (node.core ? CORE_H : NODE_H) + (lines - 1) * MARK_ROW;
    rowH[node.row] = Math.max(rowH[node.row] || 0, node.h);
  }
  const rowY = [];
  rowH.forEach((h, r) => { rowY[r] = r ? rowY[r - 1] + rowH[r - 1] + ROW_GAP : TOP; });
  // Every node in a row takes the row's height: tops and bottoms line up, and the space between
  // a node and the one below it is always ROW_GAP, never a band left by a taller row-mate.
  for (const node of Object.values(m)) {
    const [x, w] = COLS[node.col];
    node.h = rowH[node.row];
    node.box = [x, rowY[node.row], w, node.h];
  }
  const bottom = Math.max(...Object.values(m).map(n => n.box[1] + n.box[3]));
  return bottom + 44;
}

// One edge's path, from where its two nodes sit. Flow inside a row runs straight at FLOW_Y below
// the row's top; everything else bends with the same soft curves and rounded corners as before.
function edgePath(id, m, height) {
  const B = k => { const [x, y, w, h] = m[k].box; return { x, y, w, h, r: x + w, b: y + h, cx: x + w / 2 }; };
  const curve = (x1, y1, x2, y2) => `M${x1} ${y1} C ${x1 + 22} ${y1} ${x2 - 22} ${y2} ${x2} ${y2}`;
  const across = (a, b2) => `M${a.r} ${a.y + FLOW_Y} H ${b2.x}`;
  const down = (a, b2) => `M${a.cx} ${a.b} V ${b2.y}`;
  switch (id) {
    case 'e-timers': { const a = B('timers'), b2 = B('inbox'); return curve(a.r, a.y + 60, b2.x, b2.y + 40); }
    case 'e-surfaces': { const a = B('surfaces'), b2 = B('inbox'); return curve(a.r, a.y + FLOW_Y, b2.x, b2.y + FLOW_Y); }
    case 'e-sources': { const a = B('sources'), b2 = B('inbox'); return curve(a.r, a.y + 60, b2.x, b2.b - 24); }
    case 'e-decide': return across(B('inbox'), B('decide'));
    case 'e-run': return across(B('decide'), B('runs'));
    case 'e-result': return across(B('runs'), B('results'));
    // Recorded on the task: up through the empty corner above Results, into Memory's right side.
    case 'e-record': { const r = B('results'), mm = B('memory'); const x = r.x + 44, y = mm.y + 60;
      return `M${x} ${r.y} V ${y + 12} Q ${x} ${y} ${x - 12} ${y} H ${mm.r}`; }
    // Someone is told: down the right margin, past Asks, into the Outbox.
    case 'e-tell': { const r = B('results'), o = B('outbox'); const x = VIEW_W - 8, y1 = r.y + 44, y2 = o.y + 44;
      return `M${r.r} ${y1} H ${x - 10} Q ${x} ${y1} ${x} ${y1 + 10} V ${y2 - 10} Q ${x} ${y2} ${x - 10} ${y2} H ${o.r}`; }
    case 'e-recall': { const a = B('memory'), d = B('decide'); const y = a.y + 90;
      return `M${a.x} ${y} H ${d.cx + 22} Q ${d.cx} ${y} ${d.cx} ${y + 22} V ${d.y}`; }
    case 'e-memory': return down(B('memory'), B('runs'));
    case 'e-dream': { const a = B('dream'), b2 = B('memory'); return `M${a.r} ${a.y + 60} H ${b2.x}`; }
    // Into the inbox from below: left from Goals, then up under the inbox's middle.
    case 'e-goals': { const a = B('goals'), i = B('inbox'); const y = a.y + 60;
      return `M${a.x} ${y} H ${i.cx + 12} Q ${i.cx} ${y} ${i.cx} ${y - 12} V ${i.b}`; }
    case 'e-perm': return down(B('runs'), B('permissions'));
    case 'e-tools': { const p = B('permissions'), t = B('tools'); const gx = (t.r + p.x) / 2, y1 = p.y + 92, y2 = t.y + 40;
      return `M${p.x} ${y1} H ${gx + 8} Q ${gx} ${y1} ${gx} ${y1 + 8} V ${y2 - 8} Q ${gx} ${y2} ${gx - 8} ${y2} H ${t.r}`; }
    case 'e-held': { const a = B('permissions'), b2 = B('asks'); return `M${a.r} ${a.y + 60} H ${b2.x}`; }
    case 'e-yes': { const a = B('asks'), r = B('results'); return `M${a.cx} ${a.y} V ${r.b}`; }
    case 'e-speak': { const sp = B('speaking'), o = B('outbox'); return `M${sp.r} ${sp.y + 60} H ${o.x}`; }
    case 'e-settimer': { const a = B('runs'), t = B('timers'); const x = a.r - 22, up = a.y - 14, gap = (a.r + COLS.E[0]) / 2;
      return `M${x} ${a.y} V ${up + 10} Q ${x} ${up} ${x + 10} ${up} H ${gap - 10} Q ${gap} ${up} ${gap} ${up - 10} V 16 Q ${gap} 6 ${gap - 10} 6 H ${t.cx + 10} Q ${t.cx} 6 ${t.cx} 16 V ${t.y}`; }
    case 'e-deliver': { const o = B('outbox'), s2 = B('surfaces'); const x = o.cx, y = height - 14, sy = s2.y + FLOW_Y;
      return `M${x} ${o.b} V ${y - 14} Q ${x} ${y} ${x - 14} ${y} H 22 Q 8 ${y} 8 ${y - 14} V ${sy + 14} Q 8 ${sy} 20 ${sy}`; }
    default: return '';
  }
}

// The order the phone layout lists the parts in: what starts work, then the flow.
const STACK_ORDER = ['timers', 'surfaces', 'sources', 'dream', 'goals', 'inbox', 'decide', 'memory', 'runs', 'permissions', 'tools', 'asks', 'results', 'speaking', 'outbox'];

// Generic line marks for parts, never a service's logo.
const PART_ICON = {
  telegram: 'plane', imessage: 'bubble', whatsapp: 'chat', sms: 'sms', voice: 'phone', phone: 'phone', email: 'mail', console: 'panel', webhooks: 'inbox',
  pick_task: 'tasks', judge_action: 'check', judge_actionable: 'check', judge_request: 'check', join_judgments: 'merge', write_reply: 'edit',
  attach_task: 'tasks', build_request: 'list', inherit_scopes: 'permissions', record_event: 'notes', finalize: 'done', workstream_sort: 'sort',
  executor: 'runs', coding_agents: 'terminal', dev_work: 'code', file_worker: 'files', build_proof: 'image',
  task_ledger: 'tasks', brain_graph: 'graph', notes_vault: 'notes', saved_texts: 'archive', learned_notes: 'auto', owner_context: 'user', workstreams: 'layers',
};
const STATE_WORD = { live: ['Live', 'done'], off: ['Off', ''], failing: ['Failing', 'failed'], unset: ['Not set up', ''], on: ['On', 'done'] };
// What does a decide step, as the gateway says (decidegraph.STEPS): its chip and its mark.
const BY = { jev: ['Jev', 'check'], writer: ['Reply writer', 'edit'], claude: ['Claude', 'runs'], code: ['Code', 'code'] };
// The page that lists a node's parts, when it is not the node's own page.
const PART_ROUTE = { surfaces: 'bots' };
// A kind of result's name and mark, by its key.
const RESULT_KIND = Object.fromEntries(ARCHITECTURE.results.map(([key, name, ic]) => [key, [name, ic]]));
// Only a pull request's own address is ever a link.
const PR_LINK = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;

export function initArchitecture(ctx) {
  const { api, icon, kindIcon, state } = ctx;
  const esc = ctx.escapeHTML;
  const arch = { at: 0, busy: false, open: null, part: null, hover: null, sig: null, baseAt: 0, changed: {}, redraw: null, flowTimer: 0, live: null, bots: null, connections: null, workstreams: null, learned: null, dreams: null, always: null, suggestions: null, results: null };
  const n = v => (v == null || v === '' ? '–' : Number.isFinite(Number(v)) ? Number(v).toLocaleString() : String(v));
  const pl = (count, one, many = `${one}s`) => `${n(count)} ${Number(count) === 1 ? one : many}`;
  const setting = name => (state.settings || []).find(s => s.name === name);
  const on = name => Boolean(setting(name)?.value);
  const partIcon = (key, name) => PART_ICON[key] || kindIcon(key, name);
  const fallback = (group, active = true) => (ARCHITECTURE.parts[group] || []).map(([key, name]) => ({ key, name, icon: partIcon(key, name), state: active ? 'on' : 'off' }));
  // A group the gateway lists in /architecture is drawn from it; otherwise from the description above.
  function listed(group) {
    const rows = (arch.live?.parts || []).filter(p => p.group === group);
    return rows.length ? rows.map(p => ({ key: p.key, name: p.name, icon: partIcon(p.key, p.name), state: p.active ? 'on' : 'off', value: p.count != null ? n(p.count) : '',
      does: typeof p.does === 'string' ? p.does : '', by: typeof p.by === 'string' ? p.by : '' })) : null;
  }

  // The gateway answers one console request at a time: these load once the diagram has drawn,
  // at most every 30 seconds, and redraw it when they arrive. A read that fails keeps its last value.
  function ensure(redraw) {
    arch.redraw = redraw;
    if (arch.busy || Date.now() - arch.at < 30000) return;
    arch.busy = true;
    const get = path => api(path).catch(() => undefined);
    // A gateway that does not serve /architecture (an older one) answers 404: the built-in description stands in.
    Promise.all([get('/architecture'), state.bots?.length ? Promise.resolve({ instances: state.bots }) : get('/instances'), get('/connections'),
      get('/workstreams'), get('/learned'), get('/dreams'), get('/always-rules'), get('/suggestions'), get('/results')])
      .then(([live, bots, connections, workstreams, learned, dreams, always, suggestions, results]) => {
        if (live !== undefined) arch.live = live && Array.isArray(live.parts) ? live : null;
        if (bots) arch.bots = bots.instances || [];
        if (connections) arch.connections = connections;
        if (workstreams) arch.workstreams = workstreams.workstreams || [];
        if (learned) arch.learned = learned;
        if (dreams) arch.dreams = dreams;
        if (always) arch.always = Array.isArray(always) ? always : (always.rules || []);
        if (suggestions) arch.suggestions = suggestions;
        // A gateway without /results (404) keeps the built-in kinds.
        if (results && Array.isArray(results.kinds)) arch.results = results;
      })
      .finally(() => { arch.busy = false; arch.at = Date.now(); redraw(); });
  }

  // ---- the parts of each node, and the value it shows at rest ------------------------------
  function surfaces() {
    const bot = (arch.bots || state.bots || []).find(b => b.current) || (arch.bots || state.bots || [])[0];
    let parts;
    if (bot?.contacts?.length) {
      const split = { phone: [['sms', 'SMS'], ['voice', 'Voice']], imessage: [['imessage', 'iMessage']] };
      parts = bot.contacts.flatMap(c => (split[c.kind] || [[c.kind, c.title || c.kind]])
        .map(([key, name]) => ({ key, name, icon: partIcon(key, name), state: (Array.isArray(c.missing) ? c.missing.length : c.missing) ? 'unset' : 'live' })));
      parts.push({ key: 'console', name: 'Console', icon: partIcon('console'), state: 'live' });
    } else parts = fallback('surfaces').map(p => ({ ...p, state: 'live' }));
    const live = parts.filter(p => p.state === 'live').length;
    const extra = [{ key: 'people', name: 'People', icon: 'user', value: n(state.people?.length ?? null) },
      { key: 'groups', name: 'Group chats', icon: 'groups', value: n(state.groups?.length ?? null) }];
    return { num: n(live), unit: `of ${parts.length} live`, parts, extra, marks: parts };
  }
  function sources() {
    const node = ctx.sourcesNode();
    const feeds = node.all || [];
    const stateOf = f => (!f.available ? 'unset' : !f.on ? 'off' : (f.failures > 0 || f.last_error) ? 'failing' : 'live');
    const parts = feeds.map(f => ({ key: f.source, name: f.title, icon: ctx.sourceIcon(f), state: stateOf(f) }))
      .concat(fallback('sources').map(p => ({ ...p, state: on('GATE_INBOX') || !setting('GATE_INBOX') ? 'live' : 'off' })));
    const live = parts.filter(p => p.state === 'live').length;
    return { num: node.all ? n(live) : '–', unit: node.all ? `of ${parts.length} live` : 'live', parts, marks: kindMarks(parts), perKind: true, tone: node.tone };
  }
  function timers() {
    const { followups, schedules } = ctx.timerCounts();
    const sugg = arch.suggestions;
    const parts = [
      { key: 'followups', name: 'Follow-ups', icon: 'followup', value: n(followups), to: 'timers' },
      { key: 'schedules', name: 'Schedules', icon: 'schedule', value: n(schedules), to: 'timers' },
      { key: 'suggestions', name: 'Suggestions', icon: 'auto', state: (sugg ? sugg.enabled : on('GATE_SUGGESTIONS')) ? 'on' : 'off' },
      { key: 'meeting_links', name: 'Meeting links', icon: 'calendar', state: on('MEETING_LINKS') ? 'on' : 'off' },
    ];
    return { num: n(followups + schedules), unit: 'set', parts, chips: [[pl(followups, 'follow-up'), followups ? 'running' : '', 'timers'], [pl(schedules, 'schedule'), '', 'timers']] };
  }
  function inbox() {
    const c = state.health?.inbox || state.inbox?.counts || {};
    const lanes = state.inbox?.lanes?.length;
    const failed = ctx.recentFailures('inbox');
    const parts = [
      { key: 'lanes', name: 'Lanes', icon: 'list', value: n(lanes ?? null) },
      { key: 'pending', name: 'Waiting', icon: 'coming', value: n(c.pending || 0), to: 'inbox' },
      { key: 'running', name: 'Running', icon: 'running', value: n(c.running || 0) },
      { key: 'done', name: 'Done', icon: 'done', value: n(c.done ?? null), to: 'inbox' },
      { key: 'failed', name: 'Failed', icon: 'stuck', value: n(c.failed || 0) },
    ];
    return { num: n((c.pending || 0) + (c.running || 0)), unit: 'open', parts,
      chips: [[`${n(c.done ?? null)} done`, 'done', 'inbox'], ...(failed ? [[`${failed} failed`, 'failed', 'inbox']] : [[`${c.pending || 0} waiting`, c.pending ? 'waiting' : '', 'inbox']])] };
  }
  function decide() {
    const graphOn = !setting('GATE_DECIDE_GRAPH') || on('GATE_DECIDE_GRAPH');
    const parts = listed('decide') || fallback('decide', graphOn);
    const fast = setting('GATE_FAST_MODEL')?.value;
    return { num: n(parts.length), unit: 'steps', parts, marks: parts,
      chips: [[graphOn ? 'Graph on' : 'Graph off', graphOn ? 'done' : ''], ...(fast ? [[String(fast), '']] : [])],
      extra: [{ key: 'graph', name: 'Graph', icon: 'split', state: graphOn ? 'on' : 'off' }, ...(fast ? [{ key: 'model', name: 'Model', icon: 'auto', value: String(fast) }] : [])] };
  }
  function runs() {
    const counts = state.overview?.counts || {};
    let parts = listed('runs');
    if (!parts) {
      parts = fallback('runs');
      const engine = String(setting('GATE_EXECUTOR')?.value || 'claude').toLowerCase();
      if (engine === 'jev') parts[0] = { ...parts[0], name: 'Jev' };
    }
    return { num: n(counts.running || 0), unit: 'running', parts,
      chips: [[`${counts.done_today || 0} done today`, 'done', 'runs?show=done'], [`${counts.stuck || 0} stuck`, counts.stuck ? 'failed' : '', '#home-stuck-title']],
      extra: [{ key: 'done_today', name: 'Done today', icon: 'done', value: n(counts.done_today || 0), to: 'runs?show=done' },
        { key: 'stuck', name: 'Stuck', icon: 'stuck', value: n(counts.stuck || 0), to: '#home-stuck-title' }] };
  }
  function memory() {
    const mem = state.memory;
    const total = mem ? Object.values(mem.messages?.by_kind || {}).reduce((a, b) => a + b, 0) : null;
    const value = {
      task_ledger: mem?.tasks?.ledger_entries, notes_vault: mem?.notes?.total,
      learned_notes: arch.learned ? (arch.learned.notes || []).filter(x => x.state !== 'retired').length : null,
    };
    const parts = (listed('memory') || fallback('memory').map(p => p.key === 'brain_graph' ? { ...p, state: mem?.graph?.enabled === false ? 'off' : 'on' } : p))
      .map(p => ({ ...p, value: p.value || (value[p.key] != null ? n(value[p.key]) : '') }));
    if (arch.workstreams) parts.push({ key: 'workstreams', name: 'Workstreams', icon: partIcon('workstreams'), state: 'on', value: n(arch.workstreams.length) });
    return { num: n(total), unit: 'kept', parts, marks: parts };
  }
  function tools() {
    const servers = arch.connections?.registry?.servers;
    if (!servers) return { num: '–', unit: 'connected', parts: [], marks: [] };
    const stateOf = s => (s.status === 'connected' ? 'live' : s.status === 'skipped' ? 'off' : 'unset');
    const parts = servers.map(s => ({ key: s.name, name: s.title || s.name, icon: kindIcon(s.name, s.title), state: stateOf(s) }))
      .sort((a, b) => (a.state === 'live' ? 0 : 1) - (b.state === 'live' ? 0 : 1));
    const live = parts.filter(p => p.state === 'live');
    return { num: n(live.length), unit: `of ${parts.length} connected`, parts, marks: kindMarks(parts), perKind: true };
  }
  function permissions() {
    const roles = state.rolesSummary?.roles;
    const auto = setting('GATE_AUTO_MODE');
    const always = arch.always;
    const parts = [{ key: 'hook', name: 'Permission hook', icon: 'permissions', state: 'on' },
      ...(roles || []).map(r => ({ key: `role:${r.name}`, name: r.name, icon: 'roles', value: pl(r.member_count || 0, 'person', 'people') })),
      { key: 'always', name: 'Always rules', icon: 'check', value: n(always ? always.length : null), to: 'permissions' },
      { key: 'auto', name: 'Auto mode', icon: 'auto', state: auto?.value ? 'on' : 'off' }];
    return { num: n(roles ? roles.length : null), unit: 'roles', parts,
      chips: [[auto ? `Auto mode ${auto.value ? 'on' : 'off'}` : 'Auto mode', auto?.value ? 'done' : ''], ...(always ? [[`${always.length} always`, '', 'permissions']] : [])] };
  }
  function asks() {
    const waiting = ctx.pendingRequests();
    const access = waiting.filter(r => (r.outcome?.text || '').startsWith('Asked you for access')).length;
    const held = (state.schedules || []).filter(s => s.needs_approval).length;
    const total = waiting.length + held;
    const parts = [{ key: 'calls', name: 'Held calls', icon: 'runs', value: n(waiting.length - access) },
      { key: 'access', name: 'Access asks', icon: 'permissions', value: n(access) },
      { key: 'schedules', name: 'Schedules', icon: 'schedule', value: n(held) }];
    return { num: n(total), unit: 'waiting', parts, alert: total > 0, chips: [] };
  }
  function speaking() {
    const outbox = state.health?.outbox || state.outbox?.counts || {};
    let parts = listed('speaking');
    if (!parts) {
      const switches = (state.settings || []).filter(s => /^NOTIFY_/.test(s.name) && s.name !== 'NOTIFY_ALL');
      const all = on('NOTIFY_ALL');
      parts = switches.length
        ? switches.map(s => { const word = s.name.slice(7).toLowerCase(); return { key: s.name, name: word[0].toUpperCase() + word.slice(1), icon: 'bell', state: s.value || all ? 'on' : 'off' }; })
        : fallback('speaking', false);
    }
    parts = parts.map(p => ({ ...p, icon: 'bell' }));
    const onCount = parts.filter(p => p.state === 'on').length;
    return { num: n(onCount), unit: `of ${parts.length} on`, parts, chips: [[`${n(outbox.quiet || 0)} quiet`, '', 'outbox']],
      extra: [{ key: 'quiet', name: 'Quiet', icon: 'outbox', value: n(outbox.quiet || 0), to: 'outbox' }] };
  }
  function outbox() {
    const c = state.health?.outbox || state.outbox?.counts || {};
    const failed = ctx.recentFailures('outbox');
    const parts = [['sent', 'Sent', 'send'], ['queued', 'Queued', 'running'], ['held', 'Held', 'approvals'], ['quiet', 'Quiet', 'bell'], ['failed', 'Failed', 'stuck']]
      .map(([key, name, ic]) => ({ key, name, icon: ic, value: n(key === 'queued' ? (c.queued || 0) + (c.sending || 0) : c[key] ?? null), to: 'outbox' }));
    return { num: n(c.sent ?? null), unit: 'sent', parts,
      chips: [[`${(c.queued || 0) + (c.sending || 0)} queued`, (c.queued || c.sending) ? 'running' : '', 'outbox'], [`${c.held || 0} held`, c.held ? 'waiting' : '', 'outbox'], ...(failed ? [[`${failed} failed`, 'failed', 'outbox']] : [])] };
  }
  function goals() {
    const node = ctx.goalsNode();
    const parts = (node.goals || []).filter(g => !['dropped'].includes(g.status))
      .map(g => ({ key: `goal:${g.id}`, name: g.title, icon: 'goal', value: g.status ? g.status[0].toUpperCase() + g.status.slice(1) : '' }));
    const beat = setting('GOAL_HEARTBEAT_MIN')?.value;
    if (beat) parts.unshift({ key: 'heartbeat', name: 'Heartbeat', icon: 'refresh', value: `${beat} min` });
    return { num: node.num, unit: node.unit, parts, chips: (node.chips || []).map(([t, tone]) => [t, tone, 'goals']) };
  }
  function dream() {
    const d = arch.dreams;
    const enabled = d ? d.enabled : on('GATE_DREAM');
    const nights = d?.dreams || [];
    const parts = [{ key: 'mode', name: 'Mode', icon: 'settings', value: d?.mode ? d.mode[0].toUpperCase() + d.mode.slice(1) : n(setting('DREAM_MODE')?.value) },
      { key: 'time', name: 'Time', icon: 'timers', value: d?.time || n(setting('DREAM_TIME')?.value) },
      ...nights.slice(0, 5).map(x => ({ key: `night:${x.id}`, name: x.night || x.date || 'Night', icon: 'dream', value: x.outcome ? x.outcome[0].toUpperCase() + x.outcome.slice(1) : '' }))];
    return { num: n(d ? nights.length : null), unit: 'nights', parts, chips: [[enabled ? 'On' : 'Off', enabled ? 'done' : '']],
      extra: [{ key: 'enabled', name: 'Dream', icon: 'dream', state: enabled ? 'on' : 'off' }] };
  }
  // What finished work produced (/results). At rest: how many today, and one mark per kind that
  // occurred today. Opened: every kind with its counts for today and the last 7 days; a picked kind
  // lists its results. Built in, before the gateway serves it: the kinds, no counts.
  function results() {
    const r = arch.results;
    if (!r) {
      const parts = ARCHITECTURE.results.slice(0, BUILT_IN_RESULTS).map(([key, name, ic]) => ({ key, name, icon: ic, state: 'on', pickable: true, rows: null }));
      return { num: '–', unit: 'today', parts, marks: parts };
    }
    const rows = Array.isArray(r.results) ? r.results : [];
    const parts = r.kinds.filter(k => k && k.key && (Number(k.today) > 0 || Number(k.week) > 0)).map(k => ({
      key: k.key, name: String(k.name || RESULT_KIND[k.key]?.[0] || k.key), icon: RESULT_KIND[k.key]?.[1] || 'done',
      today: Number(k.today) || 0, week: Number(k.week) || 0, pickable: true,
      value: `${n(k.today || 0)} today`, also: `${n(k.week || 0)} in 7 days`, rows: rows.filter(x => x.kind === k.key) }));
    const today = r.today || {};
    return { num: n(today.total ?? parts.reduce((a, p) => a + p.today, 0)), unit: 'today', parts, marks: parts.filter(p => p.today > 0),
      approved: today.approved };
  }
  const BUILD = { timers, surfaces, sources, dream, inbox, decide, goals, memory, runs, permissions, tools, speaking, outbox, asks, results };
  function model() {
    const out = {};
    for (const spec of ARCHITECTURE.nodes) {
      let data;
      try { data = BUILD[spec.id](); } catch { data = { num: '–', unit: '', parts: [] }; }
      // A chip that only repeats the value above it adds nothing.
      const value = `${data.num} ${data.unit}`.trim();
      // Every mark of a node answers to its own key, even when two parts share one (two phone lines).
      const seen = new Set();
      for (const mk of data.marks || []) {
        let key = mk.key, k = 2;
        while (seen.has(key)) key = `${mk.key}~${k++}`;
        seen.add(mk.key = key);
      }
      out[spec.id] = { ...spec, ...data, chips: (data.chips || []).filter(([t]) => t.trim() !== value) };
    }
    noteFlow(out);
    return out;
  }
  // Motion means something moved (2026-12-12: fewer things on screen at once). A node whose
  // value or chips changed since the last reading moved work in the last minute; the edges into and
  // out of it carry their dots for that minute, and the rest are drawn still. The first reading is
  // the baseline. A hovered, focused or opened node animates its own edges.
  const FLOW_MS = 60000;
  function noteFlow(out) {
    const now = Date.now();
    // The baseline is the first reading once the diagram's own reads have answered, and whatever
    // else lands in the few seconds after it (each read redraws once as it arrives).
    if (!(arch.at && ctx.sourcesNode().all != null)) { arch.sig = null; return; }
    if (!arch.baseAt) arch.baseAt = now;
    const settling = now - arch.baseAt < 8000;
    const sig = Object.fromEntries(Object.values(out).map(nd => [nd.id, `${nd.num}|${(nd.chips || []).map(c => c[0]).join(',')}|${(nd.parts || []).length}`]));
    if (arch.sig && !settling) for (const [id, v] of Object.entries(sig)) if (arch.sig[id] !== v) arch.changed[id] = now;
    arch.sig = sig;
    // When the last minute of flow ends, the page redraws once so its dots stop.
    const until = Math.max(0, ...Object.values(arch.changed).map(t => t + FLOW_MS)) - now;
    clearTimeout(arch.flowTimer);
    if (until > 0 && arch.redraw) arch.flowTimer = setTimeout(() => arch.redraw && arch.redraw(), until + 50);
  }
  const flowed = (id, now = Date.now()) => now - (arch.changed[id] || 0) < FLOW_MS;
  function edgeMoves(edge, m) {
    const [, from, to, dur] = edge;
    if (!dur || !hot(edge, m)) return false;
    const near = id => id && (from === id || to === id);
    return flowed(from) || flowed(to) || near(arch.open) || near(arch.hover);
  }

  // ---- drawing -----------------------------------------------------------------------------
  // Where a chip leads: a page (with a filter, "runs?show=done") or a block on this page ("#id").
  function chipHref(target) {
    if (target.startsWith('#')) return target;
    const [route, query] = target.split('?');
    return `${ctx.path(route)}${query ? `${ctx.path(route).includes('?') ? '&' : '?'}${query}` : ''}`;
  }
  function chipsSVG(chips, x, y, w) {
    const avail = w - 32;
    const widthOf = (list, pad, gap) => list.reduce((sum, [t]) => sum + Math.round(t.length * 6.1 + pad), 0) + gap * Math.max(0, list.length - 1);
    let list = chips || [], pad = 16, gap = 6;
    if (widthOf(list, pad, gap) > avail) list = list.filter(([t, tone]) => tone || !/^0 /.test(t));
    if (widthOf(list, pad, gap) > avail) { pad = 12; gap = 4; }
    while (list.length > 1 && widthOf(list, pad, gap) > avail) list = list.slice(0, -1);
    let cx = x + 16;
    return list.map(([text, tone, target]) => {
      const cw = Math.round(text.length * 6.1 + pad);
      const link = target ? ` is-link" role="link" tabindex="0" data-arch-chip="${esc(target)}" aria-label="${esc(text)}` : '';
      const out = `<g class="chip${tone ? ` tone-${tone}` : ''}${link}"><rect x="${cx}" y="${y}" width="${cw}" height="20" rx="10"/><text x="${cx + cw / 2}" y="${y + 13.5}" text-anchor="middle">${esc(text)}</text></g>`;
      cx += cw + gap;
      return out;
    }).join('');
  }
  const isDim = m => m.state === 'off' || m.state === 'unset' || m.state === 'failing';
  // Calm (2026-12-12): at rest a node shows its one value, and a chip only for something that waits
  // on the owner or is wrong, never a zero or a normal state. The rest (done counts, quiet, a model's
  // name, a switch that is on) is in the node's opened panel, one click away.
  const resting = chips => (chips || []).filter(([t, tone]) => (tone === 'waiting' || tone === 'failed') && !/^0(\s|$)/.test(String(t).trim()));
  const picked = (nodeId, key) => arch.open === nodeId && arch.part === key;
  // One mark per part, wrapped onto further lines inside the node; a part that is off is dimmed.
  // Each mark is a button: a hit area of 34 units around the 19-unit icon (28px or more on screen
  // from 1400px wide; it overlaps the next mark's by a few units, and the later mark takes that
  // sliver, never any of its neighbour's icon), a hover and focus line that stays clear of the next
  // mark, and no words until it is opened.
  function marksSVG(node, x, y, w) {
    const per = marksPerRow(w);
    return (node.marks || []).map((m, k) => {
      const mx = x + 18 + (k % per) * 29, my = y + Math.floor(k / per) * MARK_ROW;
      const sel = picked(node.id, m.key);
      return `<g class="ext-logo arch-mark${isDim(m) ? ' is-dim' : ''}${sel ? ' is-selected' : ''}" role="button" tabindex="0" data-arch-mark="${esc(m.key)}" data-arch-mark-node="${node.id}" aria-label="${esc(m.name)}" aria-expanded="${sel}">`
        + `<rect class="arch-mark-hit" x="${mx - 7.5}" y="${my - 7.5}" width="34" height="34" rx="7" pointer-events="all"/>`
        + `<rect class="arch-mark-ring" x="${mx - 3.5}" y="${my - 2.5}" width="26" height="24" rx="6"/>`
        + `<use href="#i-${esc(m.icon)}" x="${mx}" y="${my}" width="19" height="19"/></g>`;
    }).join('');
  }
  function nodeSVG(node) {
    const [x, y, w, h] = node.box;
    const cls = `node${node.core ? ' is-core' : ''}${node.alert ? ' is-alert' : ''}${node.tone === 'bad' ? ' is-bad' : ''}${arch.open === node.id ? ' is-open' : ''}`;
    const foot = node.showMarks ? marksSVG(node, x, y + 87, w) : chipsSVG(resting(node.chips), x, y + h - 32, w);
    return `<a class="${cls}" href="${esc(ctx.path(node.route))}" data-arch-node="${node.id}" aria-expanded="${arch.open === node.id}" aria-label="${esc(node.title)}: ${esc(node.num)} ${esc(node.unit)}">
    <rect class="node-bg" x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/>
    <rect class="node-icon-bg" x="${x + 14}" y="${y + 14}" width="30" height="30" rx="9"/>
    <use class="node-icon" href="#i-${node.icon}" x="${x + 20}" y="${y + 20}" width="18" height="18"/>
    <text class="node-title" x="${x + 54}" y="${y + 34}">${esc(node.title)}</text>
    <text x="${x + 16}" y="${y + 80}"><tspan class="node-num">${esc(node.num)}</tspan><tspan class="node-unit" dx="8">${esc(node.unit)}</tspan></text>
    ${foot}
  </a>`;
  }
  // An edge carries a moving dot while the part it starts from is on.
  function hot(edge, m) {
    const [, from] = edge;
    if (from === 'dream') return m.dream.chips[0]?.[0] === 'On';
    if (from === 'goals') return m.goals.num !== '0' && m.goals.num !== '–';
    if (from === 'speaking') return m.speaking.num !== '0';
    return true;
  }
  const dotSVG = (id, dur) => `<circle class="dot" r="3.2" data-dot-for="${id}"><animateMotion dur="${dur}s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle>`;
  // The dots of the drawn diagram follow the hovered and opened node without a redraw: a dot is
  // added on each edge that should move and taken off each that should not.
  function syncDots(host) {
    const svgEl = host.querySelector('.arch-svg');
    if (!svgEl || !last || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const edge of ARCHITECTURE.edges) {
      const [id, , , dur] = edge;
      const path = svgEl.querySelector(`path#${id}`);
      if (!path) continue;
      const dot = svgEl.querySelector(`circle.dot[data-dot-for="${id}"]`);
      const want = dur && path.classList.contains('is-hot') && edgeMoves(edge, last);
      if (want && !dot) path.insertAdjacentHTML('afterend', dotSVG(id, dur));
      else if (!want && dot) dot.remove();
    }
  }
  function svg(m, reduced) {
    const height = place(m);
    const edges = ARCHITECTURE.edges.map(edge => {
      const [id, , , dur, both] = edge;
      const d = edgePath(id, m, height);
      const lit = dur && hot(edge, m);
      return `<path id="${id}" class="edge ${lit ? 'is-hot' : 'is-quiet'}" d="${d}" marker-end="url(#arrow)"${both ? ' marker-start="url(#arrowStart)"' : ''}/>
    ${lit && !reduced && edgeMoves(edge, m) ? dotSVG(id, dur) : ''}`;
    }).join('');
    return `<svg class="loop-svg arch-svg" viewBox="0 0 ${VIEW_W} ${height}" role="group" aria-label="Architecture">
    <defs>
      <linearGradient id="flowGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1240" y2="0"><stop offset="0" stop-color="#8f7cff"/><stop offset="1" stop-color="#45d6c4"/></linearGradient>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#6f7bc0"/></marker>
      <marker id="arrowStart" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#6f7bc0"/></marker>
    </defs>
    ${edges}
    ${ARCHITECTURE.nodes.map(spec => nodeSVG(m[spec.id])).join('')}
  </svg>`;
  }
  // A part's state in words: a connection that is live is connected.
  const stateWord = (node, st) => (node?.id === 'tools' && st === 'live' ? ['Connected', 'done'] : STATE_WORD[st] || [st, '']);
  // One part of a node: its mark, its name, and its state or value.
  function partRow(p, extra = false, node = null, selected = null) {
    if (node?.id === 'results') return resultKindRow(p, selected);
    const dimmed = p.state === 'off' || p.state === 'unset';
    const [word, tone] = p.value && !dimmed ? [p.value, ''] : p.state ? stateWord(node, p.state) : [p.value, ''];
    const sel = !extra && selected?.has(p.key);
    // A value whose set has its own page leads there, as its chip did at rest before (calm.css).
    const value = !word ? '' : p.to
      ? `<a class="pill pill-link${tone ? ` tone-${tone}` : ''}" href="${esc(chipHref(p.to))}" data-arch-chip="${esc(p.to)}">${esc(word)}</a>`
      : `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(word)}</span>`;
    return `<li class="arch-part${dimmed ? ' is-dim' : ''}${sel ? ' is-selected' : ''}" data-arch-${extra ? 'extra' : 'part'}="${esc(p.key)}"><span class="arch-part-mark" aria-hidden="true">${icon(p.icon)}</span><span class="arch-part-name" title="${esc(p.name)}">${esc(p.name)}</span>${value}</li>`;
  }
  // A kind of result in the opened Results node: its mark, its name, its counts for today and the
  // last 7 days; the whole row is a button that picks the kind (a kind with none today has no mark).
  function resultKindRow(p, selected) {
    const sel = selected?.has(p.key);
    const pills = [p.value, p.also].filter(Boolean).map(v => `<span class="pill">${esc(v)}</span>`).join('');
    return `<li class="arch-part arch-result-kind${sel ? ' is-selected' : ''}" data-arch-part="${esc(p.key)}" data-arch-today="${p.today == null ? '' : esc(String(p.today))}">`
      + `<button type="button" class="arch-part-hit" data-arch-mark="${esc(p.key)}" data-arch-mark-node="results" aria-label="${esc(p.name)}" aria-expanded="${Boolean(sel)}"></button>`
      + `<span class="arch-part-mark" aria-hidden="true">${icon(p.icon)}</span><span class="arch-part-name" title="${esc(p.name)}">${esc(p.name)}</span>`
      + `<span class="arch-part-values">${pills}</span></li>`;
  }
  // When a result finished: the time today, the day before that.
  function when(at) {
    const d = new Date(Number(at) * 1000);
    if (!Number.isFinite(d.getTime())) return '';
    const now = new Date();
    return d.toDateString() === now.toDateString()
      ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }
  // The results of a picked kind: title, when, where it came from, an approved mark, the link.
  function resultRows(rows) {
    if (!rows) return '';
    return `<ul class="arch-results">${rows.map(x => {
      const link = PR_LINK.test(String(x.link || '')) ? `<a class="arch-result-link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(x.link.replace('https://github.com/', ''))}" title="${esc(x.link)}">${icon('external')}</a>` : '';
      const yes = x.approved ? `<span class="arch-result-yes" role="img" aria-label="Approved" title="Approved">${icon('approvals')}</span>` : '';
      const from = x.source?.name ? `<span class="pill">${esc(x.source.name)}</span>` : '';
      return `<li class="arch-result" data-arch-result="${esc(String(x.id ?? ''))}"><span class="arch-result-title">${esc(x.title || '')}</span>`
        + `<span class="arch-result-meta"><span class="arch-result-when">${esc(when(x.at))}</span>${from}${yes}${link}</span></li>`;
    }).join('')}</ul>`;
  }
  // The mark the open node has picked, and the parts it stands for. In Results a kind can be picked
  // from its row as well as its mark.
  function pickedMark(node) {
    if (!(node && arch.open === node.id && arch.part)) return null;
    return (node.marks || []).find(mk => mk.key === arch.part) || (node.parts || []).find(p => p.pickable && p.key === arch.part) || null;
  }
  const pickedKeys = mark => new Set(mark ? (mark.kind ? mark.members.map(p => p.key) : [mark.key]) : []);
  // What a picked mark is: its name; its value, state and (for a decide step) what does it as
  // chips; for a decide step what it does in one line; for a kind every part of that kind with
  // its state; and the way to the page that lists it when that is not the node's own page.
  // A part the gateway serves no detail for shows its name and state only.
  function pickInner(node, mark) {
    if (!mark) return '';
    const pill = ([word, tone]) => (word ? `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(word)}</span>` : '');
    const chips = [];
    const by = BY[mark.by];
    if (by) chips.push(`<span class="pill arch-by" data-arch-by="${esc(mark.by)}">${icon(by[1])}${esc(by[0])}</span>`);
    if (mark.kind) {
      const live = mark.members.filter(p => p.state === 'live' || p.state === 'on').length;
      chips.push(pill([`${n(live)} of ${n(mark.members.length)}`, '']));
    } else if (mark.value) chips.push(pill([mark.value, '']));
    if (mark.also) chips.push(pill([mark.also, '']));
    if (mark.state && node.id !== 'results') chips.push(pill(stateWord(node, mark.state)));
    const route = PART_ROUTE[node.id];
    const link = route && route !== node.route
      ? `<a class="button button-secondary button-small arch-open arch-pick-open" href="${esc(ctx.path(route))}" data-route="${esc(route)}">${esc(ctx.pageTitle(route))}${icon('chev')}</a>` : '';
    const members = mark.kind
      ? `<ul class="arch-pick-members">${mark.members.map(p => `<li class="arch-member${p.state === 'off' || p.state === 'unset' ? ' is-dim' : ''}" data-arch-member="${esc(p.key)}"><span class="arch-member-name">${esc(p.name)}</span>${pill(stateWord(node, p.state))}</li>`).join('')}</ul>` : '';
    return `<div class="arch-pick-card" data-arch-pick="${esc(mark.key)}">
        <span class="arch-part-mark${isDim(mark) ? ' is-dim' : ''}" aria-hidden="true">${icon(mark.icon)}</span>
        <div class="arch-pick-main">
          <div class="arch-pick-top"><h4 class="arch-pick-name">${esc(mark.name)}</h4><span class="arch-pick-chips">${chips.join('')}</span>${link}</div>
          ${mark.does ? `<p class="arch-pick-line">${esc(mark.does)}</p>` : ''}
          ${members}${node.id === 'results' ? resultRows(mark.rows) : ''}
        </div>
      </div>`;
  }
  function detailInner(node) {
    if (!node) return '';
    const mark = pickedMark(node);
    const selected = pickedKeys(mark);
    const head = node.id === 'results' && node.approved != null ? `<span class="pill" data-arch-approved>${esc(n(node.approved))} approved</span>` : '';
    return `<div class="arch-detail-head"><span class="tb-icon">${icon(node.icon)}</span><h3>${esc(node.title)}</h3>${head}
        <a class="button button-secondary button-small arch-open" href="${esc(ctx.path(node.route))}" data-route="${esc(node.route)}">${esc(ctx.pageTitle(node.route))}${icon('chev')}</a>
        <button type="button" class="icon-button arch-close" data-arch-close aria-label="Close">${icon('close')}</button></div>
      <div class="arch-pick${mark ? ' is-open' : ''}"><div class="arch-pick-inner">${pickInner(node, mark)}</div></div>
      <ul class="arch-parts">${(node.parts || []).map(p => partRow(p, false, node, selected)).join('')}${(node.extra || []).map(p => partRow(p, true, node)).join('')}</ul>`;
  }
  function detail(m, id, where) {
    const node = id ? m[id] : null;
    return `<div class="arch-detail${node ? ' is-open' : ''}" data-arch-detail="${where}"${node ? ` data-node="${id}"` : ''}><div class="arch-detail-inner">${detailInner(node)}</div></div>`;
  }
  // The phone rows: the whole row opens its node (a button under its content), and each mark and
  // each chip that leads somewhere is its own control on top of it.
  function stack(m) {
    return `<div class="loop-stack arch-stack">${STACK_ORDER.map((id, k) => {
      const node = m[id];
      const sub = node.showMarks && node.marks?.length
        ? `<span class="arch-step-marks">${node.marks.map(p => {
          const sel = picked(id, p.key);
          return `<button type="button" class="arch-step-mark${isDim(p) ? ' is-dim' : ''}${sel ? ' is-selected' : ''}" data-arch-mark="${esc(p.key)}" data-arch-mark-node="${id}" aria-label="${esc(p.name)}" aria-expanded="${sel}">${icon(p.icon)}</button>`;
        }).join('')}</span>`
        : resting(node.chips).map(([t, tone, target]) => (target
          ? `<a class="pill pill-link${tone ? ` tone-${tone}` : ''}" href="${esc(chipHref(target))}" data-arch-chip="${esc(target)}">${esc(t)}</a>`
          : `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(t)}</span>`)).join('');
      return `<div class="loop-step${node.core ? ' is-core' : ''}${node.alert ? ' is-alert' : ''}" data-arch-node="${id}" aria-expanded="${arch.open === id}">
        <button type="button" class="loop-step-hit" aria-expanded="${arch.open === id}" aria-label="${esc(node.title)}: ${esc(node.num)} ${esc(node.unit)}"></button>
        <span class="tb-icon">${icon(node.icon)}</span>
        <span><span class="loop-step-title">${esc(node.title)}</span><span class="loop-step-sub">${sub}</span></span>
        <span class="loop-step-num">${esc(node.num)}</span>
      </div>${detail(m, arch.open === id ? id : null, `stack-${id}`)}${k < STACK_ORDER.length - 1 ? '<div class="loop-link" aria-hidden="true"></div>' : ''}`;
    }).join('')}</div>`;
  }

  let last = null;
  function html() {
    const m = model();
    last = m;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Loaded once the diagram's own reads and the source health (its marks) have both answered.
    const loaded = arch.at && ctx.sourcesNode().all != null;
    return `<div class="arch" data-arch-source="${arch.live ? 'gateway' : 'built-in'}"${loaded ? ' data-arch-loaded=""' : ''}>${svg(m, reduced)}${detail(m, arch.open, 'wide')}${stack(m)}</div>`;
  }

  // Another mark of the open node: the pick moves without the panel closing. Its new content is
  // in place before anything moves, then its height eases from the old to the new and the new
  // content fades up, with the diagram's own timing; the rows under it keep their place.
  function movePick(panel, node) {
    const pick = panel.querySelector('.arch-pick');
    if (!pick) return;
    const mark = pickedMark(node);
    const wasOpen = pick.classList.contains('is-open');
    const before = pick.getBoundingClientRect().height;
    const inner = pick.querySelector('.arch-pick-inner');
    if (mark) inner.innerHTML = pickInner(node, mark);
    pick.classList.toggle('is-open', Boolean(mark));
    const keys = pickedKeys(mark);
    for (const row of panel.querySelectorAll('[data-arch-part]')) row.classList.toggle('is-selected', keys.has(row.dataset.archPart));
    if (!mark || !wasOpen || matchMedia('(prefers-reduced-motion: reduce)').matches || !pick.animate) return;
    const after = pick.getBoundingClientRect().height;
    const timing = { duration: 320, easing: 'cubic-bezier(.2, .7, .2, 1)' };
    if (Math.abs(after - before) > 1) pick.animate([{ height: `${before}px` }, { height: `${after}px` }], timing);
    inner.animate([{ opacity: 0.25 }, { opacity: 1 }], { ...timing, duration: 240 });
  }
  // A click on a node opens its parts below the diagram (on a phone, under its row); a click on a
  // mark opens the same with that part picked, and a click on another mark of the open node moves
  // the pick. A second click on the node or the picked mark, the close mark or Escape folds them.
  // Only the detail is redrawn, so the dots keep moving.
  function setOpen(host, id, part = null) {
    const moving = Boolean(id) && arch.open === id;
    arch.open = id;
    arch.part = id ? part : null;
    for (const el of host.querySelectorAll('[data-arch-node], .loop-step-hit')) {
      const nodeId = el.dataset.archNode || el.closest('[data-arch-node]')?.dataset.archNode;
      const isOpen = nodeId === id;
      el.setAttribute('aria-expanded', String(isOpen));
      if (el.dataset.archNode) el.classList.toggle('is-open', isOpen);
    }
    for (const el of host.querySelectorAll('[data-arch-mark]')) {
      const sel = Boolean(id) && el.dataset.archMarkNode === id && el.dataset.archMark === arch.part;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-expanded', String(sel));
    }
    const fill = (panel, nodeId) => {
      const inner = panel.querySelector('.arch-detail-inner');
      clearTimeout(panel._fold);
      if (nodeId) {
        if (moving && panel.dataset.node === nodeId && panel.classList.contains('is-open')) movePick(panel, last[nodeId]);
        else { inner.innerHTML = detailInner(last[nodeId]); panel.dataset.node = nodeId; }
      } else if (panel.classList.contains('is-open')) {
        // Once it has folded away, a closed panel keeps nothing: the page at rest is as it was.
        panel._fold = setTimeout(() => { if (!panel.classList.contains('is-open')) { inner.innerHTML = ''; delete panel.dataset.node; } }, 400);
      }
      panel.classList.toggle('is-open', Boolean(nodeId));
    };
    syncDots(host);
    const wide = host.querySelector('[data-arch-detail="wide"]');
    if (wide) fill(wide, id);
    for (const panel of host.querySelectorAll('[data-arch-detail^="stack-"]')) {
      const nodeId = panel.dataset.archDetail.slice(6);
      fill(panel, nodeId === id ? id : null);
    }
  }
  // A chip's way on: a page (through the console's own navigation) or a block on this page.
  function follow(target) {
    if (target.startsWith('#')) {
      const el = document.getElementById(target.slice(1));
      if (!el) return;
      // A block folded at rest opens as it is reached.
      const box = el.closest('[data-fold].is-folded');
      if (box) box.querySelector('[data-fold-toggle]')?.click();
      el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
      el.focus({ preventScroll: true });
      return;
    }
    ctx.navigate(chipHref(target));
  }
  function bind(host) {
    if (host.dataset.archBound) return;
    host.dataset.archBound = '1';
    host.addEventListener('click', event => {
      if (event.target.closest('[data-arch-close]')) { setOpen(host, null); return; }
      const mods = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      const chip = event.target.closest('[data-arch-chip]');
      if (chip) {
        if (mods && chip.tagName === 'A') return;
        event.preventDefault();
        follow(chip.dataset.archChip);
        return;
      }
      const mark = event.target.closest('[data-arch-mark]');
      if (mark) {
        event.preventDefault();
        const id = mark.dataset.archMarkNode, key = mark.dataset.archMark;
        const again = arch.open === id && arch.part === key;
        // A kind's row in the open panel picks it, and a second click unpicks it; the panel stays.
        if (mark.classList.contains('arch-part-hit')) setOpen(host, id, again ? null : key);
        else setOpen(host, again ? null : id, key);
        return;
      }
      const node = event.target.closest('[data-arch-node]');
      if (!node || mods) return;
      event.preventDefault();
      setOpen(host, arch.open === node.dataset.archNode ? null : node.dataset.archNode);
    });
    // A node under the pointer or the keyboard shows its marks and chips (architecture.css) and
    // animates its own edges.
    const hoverTo = id => { if (arch.hover !== id) { arch.hover = id; syncDots(host); } };
    host.addEventListener('pointerover', event => { if (event.pointerType !== 'touch') hoverTo(event.target.closest?.('.arch-svg a.node')?.dataset.archNode || null); });
    host.addEventListener('pointerleave', () => hoverTo(null));
    host.addEventListener('focusin', event => hoverTo(event.target.closest?.('.arch-svg a.node')?.dataset.archNode || null));
    host.addEventListener('focusout', event => { if (!host.contains(event.relatedTarget)) hoverTo(null); });
    host.addEventListener('keydown', event => {
      if (event.key === 'Escape' && arch.open) { setOpen(host, null); return; }
      // The diagram's marks and chips are SVG: Enter and Space work them as a button's would.
      const el = event.target;
      if ((event.key === 'Enter' || event.key === ' ') && el instanceof SVGElement && el.matches('[data-arch-mark], [data-arch-chip]')) {
        event.preventDefault();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    });
  }

  return { html, ensure, bind, model };
}
