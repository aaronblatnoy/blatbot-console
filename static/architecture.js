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
  nodes: [
    { id: 'timers', title: 'Timers', icon: 'timers', route: 'timers', box: [20, 30, 224, 120] },
    { id: 'surfaces', title: 'Surfaces', icon: 'people', route: 'people', box: [20, 180, 224, 120], showMarks: true },
    { id: 'sources', title: 'Watched sources', icon: 'external', route: 'proactive', box: [20, 330, 224, 120], showMarks: true },
    { id: 'dream', title: 'Dream', icon: 'dream', route: 'memory', box: [284, 20, 196, 120] },
    { id: 'inbox', title: 'Event inbox', icon: 'inbox', route: 'inbox', box: [284, 200, 196, 132] },
    { id: 'decide', title: 'Decide', icon: 'split', route: 'settings', box: [520, 200, 196, 132], showMarks: true },
    { id: 'goals', title: 'Goals', icon: 'goal', route: 'goals', box: [520, 390, 196, 120] },
    { id: 'memory', title: 'Memory', icon: 'memory', route: 'memory', box: [756, 20, 236, 120], showMarks: true },
    { id: 'runs', title: 'Runs and sessions', icon: 'runs', route: 'runs', box: [756, 180, 236, 172], core: true },
    { id: 'permissions', title: 'Permissions', icon: 'permissions', route: 'permissions', box: [756, 390, 236, 120] },
    { id: 'tools', title: 'Tools', icon: 'plug', route: 'connections', box: [756, 546, 236, 120], showMarks: true },
    { id: 'speaking', title: 'Speaking', icon: 'bell', route: 'settings', box: [1032, 20, 188, 120] },
    { id: 'outbox', title: 'Outbox', icon: 'outbox', route: 'outbox', box: [1032, 196, 188, 140] },
    { id: 'asks', title: 'Asks', icon: 'approvals', route: 'approvals', box: [1032, 390, 188, 120] },
  ],
  // [id, from, to, path, seconds for one dot to travel it (0: a quiet edge, no dot), both ways]
  edges: [
    ['e-timers', 'timers', 'inbox', 'M244 90 C 266 90 262 220 284 220', 2.8],
    ['e-surfaces', 'surfaces', 'inbox', 'M244 240 C 264 240 264 266 284 266', 2.8],
    ['e-sources', 'sources', 'inbox', 'M244 390 C 266 390 262 312 284 312', 2.8],
    ['e-decide', 'inbox', 'decide', 'M480 266 H 520', 2.4],
    ['e-run', 'decide', 'runs', 'M716 266 H 756', 2.4],
    ['e-recall', 'memory', 'decide', 'M756 110 H 640 Q 618 110 618 132 V 200', 0],
    ['e-memory', 'memory', 'runs', 'M874 140 V 180', 0, true],
    ['e-dream', 'dream', 'memory', 'M480 80 H 756', 4.2],
    ['e-goals', 'goals', 'runs', 'M716 450 C 740 450 736 330 756 330', 3.2],
    ['e-perm', 'runs', 'permissions', 'M874 352 V 390', 0],
    ['e-tools', 'permissions', 'tools', 'M874 510 V 546', 0],
    ['e-held', 'permissions', 'asks', 'M992 450 H 1032', 2.4],
    ['e-ask', 'asks', 'outbox', 'M1126 390 V 336', 2.4],
    ['e-send', 'runs', 'outbox', 'M992 266 H 1032', 2.4],
    ['e-speak', 'speaking', 'outbox', 'M1126 140 V 196', 0],
    ['e-settimer', 'runs', 'timers', 'M970 180 V 166 Q 970 156 980 156 H 1000 Q 1010 156 1010 146 V 16 Q 1010 6 1000 6 H 142 Q 132 6 132 16 V 30', 6],
    ['e-deliver', 'outbox', 'surfaces', 'M1220 300 Q 1234 300 1234 314 V 686 Q 1234 700 1220 700 H 22 Q 8 700 8 686 V 254 Q 8 240 20 240', 6],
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
    return { num: n(live), unit: `of ${parts.length} live`, parts, extra, marks: dedupe(parts.filter(p => p.state === 'live')) };
  }
  function sources() {
    const node = ctx.sourcesNode();
    const feeds = node.all || [];
    const stateOf = f => (!f.available ? 'unset' : !f.on ? 'off' : (f.failures > 0 || f.last_error) ? 'failing' : 'live');
    const parts = feeds.map(f => ({ key: f.source, name: f.title, icon: ctx.sourceIcon(f), state: stateOf(f) }))
      .concat(fallback('sources').map(p => ({ ...p, state: on('GATE_INBOX') || !setting('GATE_INBOX') ? 'live' : 'off' })));
    const marks = [];
    for (const p of parts.filter(p => p.state !== 'unset')) if (!marks.some(m => m.icon === p.icon)) marks.push(p);
    const live = feeds.filter(f => stateOf(f) === 'live').length;
    return { num: node.all ? n(live) : '–', unit: node.all ? `of ${feeds.length} live` : 'live', parts, marks, tone: node.tone };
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
    return { num: n(parts.length), unit: 'steps', parts, marks: dedupe(parts),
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
    return { num: n(total), unit: 'kept', parts, marks: dedupe(parts) };
  }
  function tools() {
    const servers = arch.connections?.registry?.servers;
    if (!servers) return { num: '–', unit: 'connected', parts: [], marks: [] };
    const stateOf = s => (s.status === 'connected' ? 'live' : s.status === 'skipped' ? 'off' : 'unset');
    const parts = servers.map(s => ({ key: s.name, name: s.title || s.name, icon: kindIcon(s.name, s.title), state: stateOf(s) }))
      .sort((a, b) => (a.state === 'live' ? 0 : 1) - (b.state === 'live' ? 0 : 1));
    const live = parts.filter(p => p.state === 'live');
    return { num: n(live.length), unit: `of ${parts.length} connected`, parts, marks: dedupe(live) };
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
    return { num: n(total), unit: 'waiting', parts, alert: total > 0,
      chips: [[`${n(total)} waiting`, total ? 'waiting' : '']] };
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
  function dedupe(parts) {
    const out = [];
    for (const p of parts.filter(p => p.state !== 'off' && p.state !== 'unset')) if (!out.some(m => m.icon === p.icon)) out.push(p);
    return out;
  }

  function model() {
    const out = {};
    for (const spec of ARCHITECTURE.nodes) {
      let data;
      try { data = BUILD[spec.id](); } catch { data = { num: '–', unit: '', parts: [] }; }
      out[spec.id] = { ...spec, ...data };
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
  function marksSVG(marks, x, y, w) {
    const room = Math.max(1, Math.floor((w - 32 + 10) / 29));
    return (marks || []).slice(0, room).map((m, k) => `<g class="ext-logo arch-mark" pointer-events="none"><use href="#i-${esc(m.icon)}" x="${x + 18 + k * 29}" y="${y}" width="19" height="19"><title>${esc(m.name)}</title></use></g>`).join('');
  }
  function nodeSVG(node) {
    const [x, y, w, h] = node.box;
    const cls = `node${node.core ? ' is-core' : ''}${node.alert ? ' is-alert' : ''}${node.tone === 'bad' ? ' is-bad' : ''}${arch.open === node.id ? ' is-open' : ''}`;
    const foot = node.showMarks && (node.marks?.length || !node.chips) ? marksSVG(node.marks, x, y + h - 33, w) : chipsSVG(node.chips, x, y + h - 32, w);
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
    if (from === 'dream') return m.dream.chips[0][0] === 'On';
    if (from === 'goals') return m.goals.num !== '0' && m.goals.num !== '–';
    if (from === 'speaking') return m.speaking.num !== '0';
    return true;
  }
  function svg(m, reduced) {
    const edges = ARCHITECTURE.edges.map(edge => {
      const [id, , , d, dur, both] = edge;
      const moving = dur && hot(edge, m);
      return `<path id="${id}" class="edge ${moving ? 'is-hot' : 'is-quiet'}" d="${d}" marker-end="url(#arrow)"${both ? ' marker-start="url(#arrowStart)"' : ''}/>
    ${moving && !reduced ? `<circle class="dot" r="3.2"><animateMotion dur="${dur}s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle>` : ''}`;
    }).join('');
    return `<svg class="loop-svg arch-svg" viewBox="0 0 1240 712" role="group" aria-label="Architecture">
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
  function partRow(p) {
    const dimmed = p.state === 'off' || p.state === 'unset';
    const [word, tone] = p.value && !dimmed ? [p.value, ''] : p.state ? STATE_WORD[p.state] || [p.state, ''] : [p.value, ''];
    return `<li class="arch-part${dimmed ? ' is-dim' : ''}" data-arch-part="${esc(p.key)}"><span class="arch-part-mark" aria-hidden="true">${icon(p.icon)}</span><span class="arch-part-name" title="${esc(p.name)}">${esc(p.name)}</span>${word ? `<span class="pill${tone ? ` tone-${tone}` : ''}">${esc(word)}</span>` : ''}</li>`;
  }
  function detailInner(node) {
    if (!node) return '';
    const rows = [...(node.parts || []), ...(node.extra || [])];
    return `<div class="arch-detail-head"><span class="tb-icon">${icon(node.icon)}</span><h3>${esc(node.title)}</h3>
        <a class="button button-secondary button-small arch-open" href="${esc(ctx.path(node.route))}" data-route="${esc(node.route)}">${esc(ctx.pageTitle(node.route))}${icon('chev')}</a>
        <button type="button" class="icon-button arch-close" data-arch-close aria-label="Close">${icon('close')}</button></div>
      <ul class="arch-parts">${rows.map(partRow).join('')}</ul>`;
  }
  function detail(m, id, where) {
    const node = id ? m[id] : null;
    return `<div class="arch-detail${node ? ' is-open' : ''}" data-arch-detail="${where}"${node ? ` data-node="${id}"` : ''}><div class="arch-detail-inner">${detailInner(node)}</div></div>`;
  }
  function stack(m) {
    return `<div class="loop-stack arch-stack">${STACK_ORDER.map((id, k) => {
      const node = m[id];
      const sub = node.showMarks && node.marks?.length
        ? `<span class="arch-step-marks" aria-hidden="true">${node.marks.slice(0, 8).map(p => icon(p.icon)).join('')}</span>`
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
