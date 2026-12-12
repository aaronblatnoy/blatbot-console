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
// At rest a node shows its name, a value and marks; a click opens its parts below the diagram
// (each part's name and state) with the way to its page. Loaded by console.js.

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
    { id: 'memory', title: 'Memory', icon: 'memory', route: 'memory', col: 'D', row: 0, showMarks: true },
    { id: 'runs', title: 'Runs and sessions', icon: 'runs', route: 'runs', col: 'D', row: 1, core: true },
    { id: 'permissions', title: 'Permissions', icon: 'permissions', route: 'permissions', col: 'D', row: 2 },
    { id: 'tools', title: 'Tools', icon: 'plug', route: 'connections', col: 'D', row: 3, showMarks: true },
    { id: 'speaking', title: 'Speaking', icon: 'bell', route: 'settings', col: 'E', row: 0 },
    { id: 'outbox', title: 'Outbox', icon: 'outbox', route: 'outbox', col: 'E', row: 1 },
    { id: 'asks', title: 'Asks', icon: 'approvals', route: 'approvals', col: 'E', row: 2 },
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
    ['e-goals', 'goals', 'runs', 3.2],
    ['e-perm', 'runs', 'permissions', 0],
    ['e-tools', 'permissions', 'tools', 0],
    ['e-held', 'permissions', 'asks', 2.4],
    ['e-ask', 'asks', 'outbox', 2.4],
    ['e-send', 'runs', 'outbox', 2.4],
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
};

// The grid: column x and width, node heights, and how marks wrap inside a node.
const COLS = { A: [20, 224], B: [284, 196], C: [520, 196], D: [756, 236], E: [1032, 188] };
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
    if (!k) kinds.push(k = { key: `kind:${p.icon}`, icon: p.icon, names: [], state: 'off' });
    k.names.push(p.name);
    if (p.state === 'live' || p.state === 'on') k.state = 'live';
  }
  return kinds.map(k => ({ ...k, name: k.names.join(', ') }));
}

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
    case 'e-send': return across(B('runs'), B('outbox'));
    case 'e-recall': { const a = B('memory'), d = B('decide'); const y = a.y + 90;
      return `M${a.x} ${y} H ${d.cx + 22} Q ${d.cx} ${y} ${d.cx} ${y + 22} V ${d.y}`; }
    case 'e-memory': return down(B('memory'), B('runs'));
    case 'e-dream': { const a = B('dream'), b2 = B('memory'); return `M${a.r} ${a.y + 60} H ${b2.x}`; }
    case 'e-goals': { const a = B('goals'), b2 = B('runs'); return curve(a.r, a.y + 60, b2.x, b2.b - 22); }
    case 'e-perm': return down(B('runs'), B('permissions'));
    case 'e-tools': return down(B('permissions'), B('tools'));
    case 'e-held': { const a = B('permissions'), b2 = B('asks'); return `M${a.r} ${a.y + 60} H ${b2.x}`; }
    case 'e-ask': { const a = B('asks'), b2 = B('outbox'); return `M${a.cx} ${a.y} V ${b2.b}`; }
    case 'e-speak': return down(B('speaking'), B('outbox'));
    case 'e-settimer': { const a = B('runs'), t = B('timers'); const x = a.r - 22, up = a.y - 14, gap = (a.r + COLS.E[0]) / 2;
      return `M${x} ${a.y} V ${up + 10} Q ${x} ${up} ${x + 10} ${up} H ${gap - 10} Q ${gap} ${up} ${gap} ${up - 10} V 16 Q ${gap} 6 ${gap - 10} 6 H ${t.cx + 10} Q ${t.cx} 6 ${t.cx} 16 V ${t.y}`; }
    case 'e-deliver': { const o = B('outbox'), s2 = B('surfaces'); const x = VIEW_W - 6, y = height - 14, sy = s2.y + FLOW_Y;
      return `M${o.r} ${o.b - 36} Q ${x} ${o.b - 36} ${x} ${o.b - 22} V ${y - 14} Q ${x} ${y} ${x - 14} ${y} H 22 Q 8 ${y} 8 ${y - 14} V ${sy + 14} Q 8 ${sy} 20 ${sy}`; }
    default: return '';
  }
}

// The order the phone layout lists the parts in: what starts work, then the flow.
const STACK_ORDER = ['timers', 'surfaces', 'sources', 'dream', 'goals', 'inbox', 'decide', 'memory', 'runs', 'permissions', 'tools', 'asks', 'speaking', 'outbox'];

// Generic line marks for parts, never a service's logo.
const PART_ICON = {
  telegram: 'plane', imessage: 'bubble', whatsapp: 'chat', sms: 'sms', voice: 'phone', phone: 'phone', email: 'mail', console: 'panel', webhooks: 'inbox',
  pick_task: 'tasks', judge_action: 'check', judge_actionable: 'check', judge_request: 'check', join_judgments: 'merge', write_reply: 'edit',
  attach_task: 'tasks', build_request: 'list', inherit_scopes: 'permissions', record_event: 'notes', finalize: 'done', workstream_sort: 'sort',
  executor: 'runs', coding_agents: 'terminal', dev_work: 'code', file_worker: 'files', build_proof: 'image',
  task_ledger: 'tasks', brain_graph: 'graph', notes_vault: 'notes', saved_texts: 'archive', learned_notes: 'auto', owner_context: 'user', workstreams: 'layers',
};
const STATE_WORD = { live: ['Live', 'done'], off: ['Off', ''], failing: ['Failing', 'failed'], unset: ['Not set up', ''], on: ['On', 'done'] };

export function initArchitecture(ctx) {
  const { api, icon, kindIcon, state } = ctx;
  const esc = ctx.escapeHTML;
  const arch = { at: 0, busy: false, open: null, live: null, bots: null, connections: null, workstreams: null, learned: null, dreams: null, always: null, suggestions: null };
  const n = v => (v == null || v === '' ? '–' : Number.isFinite(Number(v)) ? Number(v).toLocaleString() : String(v));
  const pl = (count, one, many = `${one}s`) => `${n(count)} ${Number(count) === 1 ? one : many}`;
  const setting = name => (state.settings || []).find(s => s.name === name);
  const on = name => Boolean(setting(name)?.value);
  const partIcon = (key, name) => PART_ICON[key] || kindIcon(key, name);
  const fallback = (group, active = true) => (ARCHITECTURE.parts[group] || []).map(([key, name]) => ({ key, name, icon: partIcon(key, name), state: active ? 'on' : 'off' }));
  // A group the gateway lists in /architecture is drawn from it; otherwise from the description above.
  function listed(group) {
    const rows = (arch.live?.parts || []).filter(p => p.group === group);
    return rows.length ? rows.map(p => ({ key: p.key, name: p.name, icon: partIcon(p.key, p.name), state: p.active ? 'on' : 'off', value: p.count != null ? n(p.count) : '' })) : null;
  }

  // The gateway answers one console request at a time: these load once the diagram has drawn,
  // at most every 30 seconds, and redraw it when they arrive. A read that fails keeps its last value.
  function ensure(redraw) {
    if (arch.busy || Date.now() - arch.at < 30000) return;
    arch.busy = true;
    const get = path => api(path).catch(() => undefined);
    // A gateway that does not serve /architecture (an older one) answers 404: the built-in description stands in.
    Promise.all([get('/architecture'), state.bots?.length ? Promise.resolve({ instances: state.bots }) : get('/instances'), get('/connections'),
      get('/workstreams'), get('/learned'), get('/dreams'), get('/always-rules'), get('/suggestions')])
      .then(([live, bots, connections, workstreams, learned, dreams, always, suggestions]) => {
        if (live !== undefined) arch.live = live && Array.isArray(live.parts) ? live : null;
        if (bots) arch.bots = bots.instances || [];
        if (connections) arch.connections = connections;
        if (workstreams) arch.workstreams = workstreams.workstreams || [];
        if (learned) arch.learned = learned;
        if (dreams) arch.dreams = dreams;
        if (always) arch.always = Array.isArray(always) ? always : (always.rules || []);
        if (suggestions) arch.suggestions = suggestions;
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
      { key: 'followups', name: 'Follow-ups', icon: 'followup', value: n(followups) },
      { key: 'schedules', name: 'Schedules', icon: 'schedule', value: n(schedules) },
      { key: 'suggestions', name: 'Suggestions', icon: 'auto', state: (sugg ? sugg.enabled : on('GATE_SUGGESTIONS')) ? 'on' : 'off' },
      { key: 'meeting_links', name: 'Meeting links', icon: 'calendar', state: on('MEETING_LINKS') ? 'on' : 'off' },
    ];
    return { num: n(followups + schedules), unit: 'set', parts, chips: [[pl(followups, 'follow-up'), followups ? 'running' : ''], [pl(schedules, 'schedule'), '']] };
  }
  function inbox() {
    const c = state.health?.inbox || state.inbox?.counts || {};
    const lanes = state.inbox?.lanes?.length;
    const failed = ctx.recentFailures('inbox');
    const parts = [
      { key: 'lanes', name: 'Lanes', icon: 'list', value: n(lanes ?? null) },
      { key: 'pending', name: 'Waiting', icon: 'coming', value: n(c.pending || 0) },
      { key: 'running', name: 'Running', icon: 'running', value: n(c.running || 0) },
      { key: 'done', name: 'Done', icon: 'done', value: n(c.done ?? null) },
      { key: 'failed', name: 'Failed', icon: 'stuck', value: n(c.failed || 0) },
    ];
    return { num: n((c.pending || 0) + (c.running || 0)), unit: 'open', parts,
      chips: [[`${n(c.done ?? null)} done`, 'done'], ...(failed ? [[`${failed} failed`, 'failed']] : [[`${c.pending || 0} waiting`, c.pending ? 'waiting' : '']])] };
  }
  function decide() {
    const graphOn = !setting('GATE_DECIDE_GRAPH') || on('GATE_DECIDE_GRAPH');
    const parts = listed('decide') || fallback('decide', graphOn);
    const fast = setting('GATE_FAST_MODEL')?.value;
    return { num: n(parts.length), unit: 'steps', parts, marks: parts,
      chips: [[graphOn ? 'Graph on' : 'Graph off', graphOn ? 'done' : ''], ...(fast ? [[String(fast), '']] : [])] };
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
      chips: [[`${counts.done_today || 0} done today`, 'done'], [`${counts.stuck || 0} stuck`, counts.stuck ? 'failed' : '']] };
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
      { key: 'always', name: 'Always rules', icon: 'check', value: n(always ? always.length : null) },
      { key: 'auto', name: 'Auto mode', icon: 'auto', state: auto?.value ? 'on' : 'off' }];
    return { num: n(roles ? roles.length : null), unit: 'roles', parts,
      chips: [[auto ? `Auto mode ${auto.value ? 'on' : 'off'}` : 'Auto mode', auto?.value ? 'done' : ''], ...(always ? [[`${always.length} always`, '']] : [])] };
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
    return { num: n(onCount), unit: `of ${parts.length} on`, parts, chips: [[`${n(outbox.quiet || 0)} quiet`, '']] };
  }
  function outbox() {
    const c = state.health?.outbox || state.outbox?.counts || {};
    const failed = ctx.recentFailures('outbox');
    const parts = [['sent', 'Sent', 'send'], ['queued', 'Queued', 'running'], ['held', 'Held', 'approvals'], ['quiet', 'Quiet', 'bell'], ['failed', 'Failed', 'stuck']]
      .map(([key, name, ic]) => ({ key, name, icon: ic, value: n(key === 'queued' ? (c.queued || 0) + (c.sending || 0) : c[key] ?? null) }));
    return { num: n(c.sent ?? null), unit: 'sent', parts,
      chips: [[`${(c.queued || 0) + (c.sending || 0)} queued`, (c.queued || c.sending) ? 'running' : ''], [`${c.held || 0} held`, c.held ? 'waiting' : ''], ...(failed ? [[`${failed} failed`, 'failed']] : [])] };
  }
  function goals() {
    const node = ctx.goalsNode();
    const parts = (node.goals || []).filter(g => !['dropped'].includes(g.status))
      .map(g => ({ key: `goal:${g.id}`, name: g.title, icon: 'goal', value: g.status ? g.status[0].toUpperCase() + g.status.slice(1) : '' }));
    const beat = setting('GOAL_HEARTBEAT_MIN')?.value;
    if (beat) parts.unshift({ key: 'heartbeat', name: 'Heartbeat', icon: 'refresh', value: `${beat} min` });
    return { num: node.num, unit: node.unit, parts, chips: node.chips };
  }
  function dream() {
    const d = arch.dreams;
    const enabled = d ? d.enabled : on('GATE_DREAM');
    const nights = d?.dreams || [];
    const parts = [{ key: 'mode', name: 'Mode', icon: 'settings', value: d?.mode ? d.mode[0].toUpperCase() + d.mode.slice(1) : n(setting('DREAM_MODE')?.value) },
      { key: 'time', name: 'Time', icon: 'timers', value: d?.time || n(setting('DREAM_TIME')?.value) },
      ...nights.slice(0, 5).map(x => ({ key: `night:${x.id}`, name: x.night || x.date || 'Night', icon: 'dream', value: x.outcome ? x.outcome[0].toUpperCase() + x.outcome.slice(1) : '' }))];
    return { num: n(d ? nights.length : null), unit: 'nights', parts, chips: [[enabled ? 'On' : 'Off', enabled ? 'done' : '']] };
  }
  const BUILD = { timers, surfaces, sources, dream, inbox, decide, goals, memory, runs, permissions, tools, speaking, outbox, asks };
  function model() {
    const out = {};
    for (const spec of ARCHITECTURE.nodes) {
      let data;
      try { data = BUILD[spec.id](); } catch { data = { num: '–', unit: '', parts: [] }; }
      // A chip that only repeats the value above it adds nothing.
      const value = `${data.num} ${data.unit}`.trim();
      out[spec.id] = { ...spec, ...data, chips: (data.chips || []).filter(([t]) => t.trim() !== value) };
    }
    return out;
  }

  // ---- drawing -----------------------------------------------------------------------------
  function chipsSVG(chips, x, y, w) {
    const avail = w - 32;
    const widthOf = (list, pad, gap) => list.reduce((sum, [t]) => sum + Math.round(t.length * 6.1 + pad), 0) + gap * Math.max(0, list.length - 1);
    let list = chips || [], pad = 16, gap = 6;
    if (widthOf(list, pad, gap) > avail) list = list.filter(([t, tone]) => tone || !/^0 /.test(t));
    if (widthOf(list, pad, gap) > avail) { pad = 12; gap = 4; }
    while (list.length > 1 && widthOf(list, pad, gap) > avail) list = list.slice(0, -1);
    let cx = x + 16;
    return list.map(([text, tone]) => {
      const cw = Math.round(text.length * 6.1 + pad);
      const out = `<g class="chip${tone ? ` tone-${tone}` : ''}"><rect x="${cx}" y="${y}" width="${cw}" height="20" rx="10"/><text x="${cx + cw / 2}" y="${y + 13.5}" text-anchor="middle">${esc(text)}</text></g>`;
      cx += cw + gap;
      return out;
    }).join('');
  }
  // One mark per part, wrapped onto further lines inside the node; a part that is off is dimmed.
  function marksSVG(marks, x, y, w) {
    const per = marksPerRow(w);
    return (marks || []).map((m, k) => {
      const dim = m.state === 'off' || m.state === 'unset' || m.state === 'failing' ? ' is-dim' : '';
      return `<g class="ext-logo arch-mark${dim}" pointer-events="none"><use href="#i-${esc(m.icon)}" x="${x + 18 + (k % per) * 29}" y="${y + Math.floor(k / per) * MARK_ROW}" width="19" height="19"><title>${esc(m.name)}</title></use></g>`;
    }).join('');
  }
  function nodeSVG(node) {
    const [x, y, w, h] = node.box;
    const cls = `node${node.core ? ' is-core' : ''}${node.alert ? ' is-alert' : ''}${node.tone === 'bad' ? ' is-bad' : ''}${arch.open === node.id ? ' is-open' : ''}`;
    const foot = node.showMarks ? marksSVG(node.marks, x, y + 87, w) : chipsSVG(node.chips, x, y + h - 32, w);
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
  function svg(m, reduced) {
    const height = place(m);
    const edges = ARCHITECTURE.edges.map(edge => {
      const [id, , , dur, both] = edge;
      const d = edgePath(id, m, height);
      const moving = dur && hot(edge, m);
      return `<path id="${id}" class="edge ${moving ? 'is-hot' : 'is-quiet'}" d="${d}" marker-end="url(#arrow)"${both ? ' marker-start="url(#arrowStart)"' : ''}/>
    ${moving && !reduced ? `<circle class="dot" r="3.2"><animateMotion dur="${dur}s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle>` : ''}`;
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
  // One part of a node: its mark, its name, and its state or value.
  function partRow(p, extra = false) {
    const dimmed = p.state === 'off' || p.state === 'unset';
    const [word, tone] = p.value && !dimmed ? [p.value, ''] : p.state ? STATE_WORD[p.state] || [p.state, ''] : [p.value, ''];
    return `<li class="arch-part${dimmed ? ' is-dim' : ''}" data-arch-${extra ? 'extra' : 'part'}="${esc(p.key)}"><span class="arch-part-mark" aria-hidden="true">${icon(p.icon)}</span><span class="arch-part-name" title="${esc(p.name)}">${esc(p.name)}</span>${word ? `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(word)}</span>` : ''}</li>`;
  }
  function detailInner(node) {
    if (!node) return '';
    return `<div class="arch-detail-head"><span class="tb-icon">${icon(node.icon)}</span><h3>${esc(node.title)}</h3>
        <a class="button button-secondary button-small arch-open" href="${esc(ctx.path(node.route))}" data-route="${esc(node.route)}">${esc(ctx.pageTitle(node.route))}${icon('chev')}</a>
        <button type="button" class="icon-button arch-close" data-arch-close aria-label="Close">${icon('close')}</button></div>
      <ul class="arch-parts">${(node.parts || []).map(p => partRow(p)).join('')}${(node.extra || []).map(p => partRow(p, true)).join('')}</ul>`;
  }
  function detail(m, id, where) {
    const node = id ? m[id] : null;
    return `<div class="arch-detail${node ? ' is-open' : ''}" data-arch-detail="${where}"${node ? ` data-node="${id}"` : ''}><div class="arch-detail-inner">${detailInner(node)}</div></div>`;
  }
  function stack(m) {
    return `<div class="loop-stack arch-stack">${STACK_ORDER.map((id, k) => {
      const node = m[id];
      const sub = node.showMarks && node.marks?.length
        ? `<span class="arch-step-marks" aria-hidden="true">${node.marks.map(p => `<span class="arch-step-mark${p.state === 'off' || p.state === 'unset' || p.state === 'failing' ? ' is-dim' : ''}">${icon(p.icon)}</span>`).join('')}</span>`
        : (node.chips || []).map(([t, tone]) => `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(t)}</span>`).join('');
      return `<button type="button" class="loop-step${node.core ? ' is-core' : ''}${node.alert ? ' is-alert' : ''}" data-arch-node="${id}" aria-expanded="${arch.open === id}">
        <span class="tb-icon">${icon(node.icon)}</span>
        <span><span class="loop-step-title">${esc(node.title)}</span><span class="loop-step-sub">${sub}</span></span>
        <span class="loop-step-num">${esc(node.num)}</span>
      </button>${detail(m, arch.open === id ? id : null, `stack-${id}`)}${k < STACK_ORDER.length - 1 ? '<div class="loop-link" aria-hidden="true"></div>' : ''}`;
    }).join('')}</div>`;
  }

  let last = null;
  function html() {
    const m = model();
    last = m;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return `<div class="arch" data-arch-source="${arch.live ? 'gateway' : 'built-in'}"${arch.at ? ' data-arch-loaded=""' : ''}>${svg(m, reduced)}${detail(m, arch.open, 'wide')}${stack(m)}</div>`;
  }

  // A click on a node opens its parts below the diagram (on a phone, under its row); a second
  // click, the close mark or Escape folds them. Only the detail is redrawn, so the dots keep moving.
  function setOpen(host, id) {
    arch.open = id;
    for (const el of host.querySelectorAll('[data-arch-node]')) {
      const isOpen = el.dataset.archNode === id;
      el.setAttribute('aria-expanded', String(isOpen));
      el.classList.toggle('is-open', isOpen);
    }
    const fill = (panel, nodeId) => {
      const inner = panel.querySelector('.arch-detail-inner');
      if (nodeId) { inner.innerHTML = detailInner(last[nodeId]); panel.dataset.node = nodeId; }
      panel.classList.toggle('is-open', Boolean(nodeId));
    };
    const wide = host.querySelector('[data-arch-detail="wide"]');
    if (wide) fill(wide, id);
    for (const panel of host.querySelectorAll('[data-arch-detail^="stack-"]')) {
      const nodeId = panel.dataset.archDetail.slice(6);
      fill(panel, nodeId === id ? id : null);
    }
  }
  function bind(host) {
    if (host.dataset.archBound) return;
    host.dataset.archBound = '1';
    host.addEventListener('click', event => {
      if (event.target.closest('[data-arch-close]')) { setOpen(host, null); return; }
      const node = event.target.closest('[data-arch-node]');
      if (!node || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setOpen(host, arch.open === node.dataset.archNode ? null : node.dataset.archNode);
    });
    host.addEventListener('keydown', event => { if (event.key === 'Escape' && arch.open) setOpen(host, null); });
  }

  return { html, ensure, bind, model };
}
