// The Tools section of the Settings page: every tool the assistant can call has one class (read, write or hard
// write), and a permission applies to each call (its class's setting, or the tool's own). The owner (2026-12-19):
// "We need to have a definitive categorization of reads / writes / hard writes", "that needs to be configurable in
// settings", "permissions for these also need to be configurable in settings".
//
// Three cards: the classes with the permission each one has (write and hard write change here; a read is always
// allowed), the tools by connection, and the changes. The table is read once per visit (GET /tools) and filtered
// here; connections are folded and a connection's rows are drawn only when it is opened. Every change posts at once,
// shows on its row that it was saved, and a failed one says so on the row and puts the control back.
import { logoFor, loadPrivateLogos, properWords } from './logos.js?v=tools2';

const CLASSES = ['read', 'write', 'hard_write'];
const CLASS_NAME = { read: 'Read', write: 'Write', hard_write: 'Hard write' };
const PERM_SEG = { allow: 'Allow', ask: 'Ask', always_allow: 'Always allow', never: 'Never' };
const PERM_VALUE = { allow: 'Allowed', ask: 'Asks', always_allow: 'Always', never: 'Never' };
const PERM_WORDS = { allow: 'Allowed', ask: 'Asks first', always_allow: 'Always allowed', never: 'Never runs' };
const CLASS_PERMS = { hard_write: ['ask', 'always_allow', 'never'], write: ['allow', 'ask', 'never'], read: ['allow'] };
const KIND_WORDS = {
  reach: 'reaches another person', release: 'merges to a default branch or deploys to production',
  access: "changes someone's access", delete: 'deletes or overwrites what cannot be restored',
  spend: 'spends money or starts paid compute', account: 'changes account or security settings',
  run: 'runs, starts or changes something in a live system', marked: 'is marked destructive by the server it runs on',
  unclassified: 'is not classified yet, so it is a hard write until it is',
};
const CONTENT_WORDS = { aws_script: 'cloud script', sql: 'SQL', graphql: 'GraphQL query', http: 'request' };
// A search or a filter that leaves this many tools or fewer shows them all at once, their connections open.
const OPEN_ALL_UNDER = 120;
const SAVED_FOR = 1600;

// The mark beside a class in the Tool classes card: a small solid key in that class's own colour, the colour its part
// of each connection's class meter has, so the card is also the key to those meters. Unconfirmed is the dotted
// outline an unconfirmed tool carries on its row.
const classKey = kind => `<span class="tc-key" data-key="${kind}" data-tone="${kind}" aria-hidden="true"></span>`;

// A tool's name in plain words. A name that is already words (the gateway sends "Add comment to pending review")
// is kept exactly; a raw one ("add_comment_to_pending_review") becomes words with its first letter capital.
export function readableName(name) {
  const text = String(name || '').trim();
  if (!text) return '';
  if (/\s/.test(text) && !/_/.test(text)) return text;
  const words = text.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : text;
}

// Is this change row about this tool (the tool itself or one of its argument rules)? A row that names its tool is
// matched on that; a row from an older gateway on its target, which was then the tool's raw name.
export function changeIsFor(ch, tool) {
  if (ch && ch.tool) return ch.tool === tool;
  const target = String(ch?.target || '');
  return target === tool || target.startsWith(`${tool}#`);
}

// The parts of a change row the page shows, from the row alone: a class (for the permission of a whole class), or
// the tool, its rule, its connection's server and name, and its own name; `named` is false for a row from an older
// gateway, which carries none of these.
export function changeView(ch, classNames) {
  if (ch.what === 'permission') {
    const t = String(ch.target || '');
    const cls = Object.keys(classNames).find(k => k === t || classNames[k].toLowerCase() === t.toLowerCase());
    if (cls) return { cls };
  }
  if (!ch.tool) return { named: false };
  return { named: true, tool: ch.tool, rule: String(ch.rule || ''), server: String(ch.server || ''),
           connection: String(ch.connection || ''), name: readableName(String(ch.target || '').split('#')[0] || ch.tool) || ch.tool };
}

export function initTools({ api, post, escapeHTML: esc, icon, formatTime, botTitle, avatarUrl }) {
  const S = {
    loaded: false, missing: false, failed: '', loading: null, drawnAt: 0,
    tools: [], by: new Map(), classes: {}, groups: [], groupBy: new Map(),
    listOpen: false, changesOpen: false, open: new Set(), openTool: '', q: '', cls: '', only: '',
    changes: null, changesFailed: '', status: new Map(), timers: new Map(), want: null,
  };
  const host = () => document.getElementById('tools-host');

  // ---- names: plain words, never a raw tool string at rest ------------------------------------------------------
  const ownServer = server => server === 'host' || server === 'inkbox';
  function connName(server) {
    if (server === '') return 'Claude Code';
    if (server === 'host') return botTitle();
    if (server === 'inkbox') return `${botTitle()} mail and phone`;
    return properWords(server);
  }
  const toolName = t => readableName(t.name || t.tool) || t.tool;
  // A connection's name: the gateway's when it gives one, written the way each product writes its own name when the
  // gateway's is only the server's words ("Github acme" is GitHub Acme).
  function connLabel(server, given) {
    if (ownServer(server) || !given) return connName(server);
    const plain = w => String(w).toLowerCase().replace(/[^a-z0-9]+/g, '');
    return plain(given) === plain(server) ? properWords(server) : given;
  }
  function targetName(target) {
    const [tool, rule] = String(target || '').split('#');
    if (CLASS_NAME[tool]) return CLASS_NAME[tool];
    const t = S.by.get(tool);
    const base = t ? `${connName(t.server)}: ${toolName(t)}` : properWords(tool.replace(/^mcp__/, '').replace(/__/g, ' '));
    if (!rule) return base;
    const r = t?.rules?.find(x => String(x.id) === rule);
    return `${base}, ${r ? ruleWords(r).toLowerCase() : 'one of its rules'}`;
  }
  function mark(group) {
    if (group.own) return `<span class="tc-logo is-own"><img src="${esc(avatarUrl())}" alt="" onerror="this.onerror=null;this.src='/static/brand.svg'"></span>`;
    const src = group.server === '' ? logoFor('claude') : logoFor(group.server, (group.tools || []).map(t => t.tool));
    return src ? `<span class="tc-logo"><img src="${esc(src)}" alt="" decoding="async"></span>` : '<span class="tc-logo is-none"></span>';
  }
  const num = n => Number(n || 0).toLocaleString();

  // ---- the data: one read, grouped by connection ---------------------------------------------------------------
  function take(data) {
    S.classes = data.classes || {};
    S.tools = (data.tools || []).map(t => ({ ...t, _hay: `${toolName(t)} ${t.label || ''} ${t.tool} ${t.purpose || ''} ${connName(t.server || '')}`.toLowerCase() }));
    S.by = new Map(S.tools.map(t => [t.tool, t]));
    const groups = new Map();
    for (const t of S.tools) {
      const key = t.server || '';
      if (!groups.has(key)) groups.set(key, { key: key || '(built-in)', server: key, name: connLabel(key, t.connection), own: ownServer(key), tools: [] });
      groups.get(key).tools.push(t);
    }
    const order = g => (g.server === 'host' ? 0 : g.server === 'inkbox' ? 1 : g.server === '' ? 2 : 3);
    S.groups = [...groups.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
    for (const g of S.groups) g.tools.sort((a, b) => toolName(a).localeCompare(toolName(b)));
    S.groupBy = new Map(S.groups.map(g => [g.key, g]));
    S.loaded = true;
  }
  function replaceTool(row) {
    const old = S.by.get(row.tool);
    if (!old) return;
    const next = { ...row, _hay: `${toolName(row)} ${row.label || ''} ${row.tool} ${row.purpose || ''} ${connName(row.server || '')}`.toLowerCase() };
    Object.keys(old).forEach(k => delete old[k]);
    Object.assign(old, next);
  }

  async function refresh() {
    if (S.loading) return S.loading;
    S.loading = (async () => {
      try {
        const [data] = await Promise.all([api('/tools'), loadPrivateLogos()]);
        take(data);
        S.missing = false;
        S.failed = '';
      } catch (error) {
        // A gateway from before the tool table has no such read: the section is not shown at all.
        if (error.status === 404) S.missing = true; else S.failed = error.message;
      } finally {
        S.loading = null;
      }
      draw();
      if (S.want) reveal(S.want);
    })();
    return S.loading;
  }

  // ---- counts ---------------------------------------------------------------------------------------------------
  const unsure = t => !t.unclassified && !t.sure;
  function counts(list) {
    const c = { read: 0, write: 0, hard_write: 0, unclassified: 0, unconfirmed: 0, total: list.length, unsureBy: { read: 0, write: 0, hard_write: 0 } };
    for (const t of list) {
      if (t.unclassified) { c.unclassified += 1; continue; }
      c[t.class] += 1;
      if (!t.sure) { c.unconfirmed += 1; c.unsureBy[t.class] += 1; }
    }
    return c;
  }

  // ---- what the list shows: a search, a class, the unclassified or the unconfirmed -----------------------------
  const filtering = () => Boolean(S.q || S.cls || S.only);
  function matches(t) {
    if (S.only === 'unclassified' && !t.unclassified) return false;
    if (S.only === 'unconfirmed' && !unsure(t)) return false;
    if (S.cls && (t.unclassified || t.class !== S.cls)) return false;
    if (S.q) for (const w of S.q.split(/\s+/)) if (w && !t._hay.includes(w)) return false;
    return true;
  }
  function shown() {
    if (!filtering()) return { groups: S.groups.map(g => ({ g, tools: g.tools })), total: S.tools.length };
    let total = 0;
    const groups = [];
    for (const g of S.groups) {
      const tools = g.tools.filter(matches);
      if (tools.length) { groups.push({ g, tools }); total += tools.length; }
    }
    return { groups, total };
  }

  // ---- drawing --------------------------------------------------------------------------------------------------
  function classSeg(current, { none = false, unsureNow = false, label, rule = '' } = {}) {
    return `<div class="tc-seg tc-class" role="radiogroup" aria-label="${esc(label)}">${CLASSES.map(c => {
      const on = !none && c === current;
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? `is-on${unsureNow ? ' is-unsure' : ''}` : ''}" data-tone="${c}" data-tc-class="${c}"${rule ? ` data-tc-rule="${esc(rule)}"` : ''}${on && unsureNow ? ' title="Confirm"' : ''}>${CLASS_NAME[c]}</button>`;
    }).join('')}</div>`;
  }
  function permSeg(choices, current, attrs, label, { fixed = false } = {}) {
    return `<div class="tc-seg tc-perm" role="radiogroup" aria-label="${esc(label)}">${choices.map(p => {
      const on = p === current;
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'is-on' : ''}" data-perm="${p}" ${attrs}${fixed ? ' disabled' : ''}>${PERM_SEG[p]}</button>`;
    }).join('')}</div>`;
  }
  function endMark(key, fallback = '') {
    const st = S.status.get(key);
    if (st?.type === 'saving') return '<span class="tc-state is-saving" aria-label="Saving"></span>';
    if (st?.type === 'saved') return `<span class="tc-state is-saved" aria-label="Saved">${icon('check')}</span>`;
    if (st?.type === 'error') return '<span class="tc-state is-error" aria-label="Not saved">!</span>';
    return fallback;
  }
  function errLine(key) {
    const st = S.status.get(key);
    return `<div class="tc-err" role="status">${st?.type === 'error' ? `<span>${esc(st.text)}</span>` : ''}</div>`;
  }

  function classesCard() {
    const c = counts(S.tools);
    const row = cls => {
      const setting = S.classes[cls] || { permission: CLASS_PERMS[cls][0], choices: CLASS_PERMS[cls] };
      const key = `class:${cls}`;
      return `<div class="tc-row tc-crow" data-tc-key="${key}" data-tone="${cls}">
        <span class="tc-mark">${classKey(cls)}</span>
        <span class="tc-name">${CLASS_NAME[cls]}</span>
        ${permSeg(setting.choices || CLASS_PERMS[cls], setting.permission, `data-tc-classperm="${cls}"`, `${CLASS_NAME[cls]} permission`, { fixed: cls === 'read' })}
        <span class="tc-val">${num(c[cls])}</span>
        <span class="tc-end">${endMark(key)}</span>
        ${errLine(key)}
      </div>`;
    };
    const look = (only, n) => n ? `<button type="button" class="tc-row tc-crow tc-look" data-tc-look="${only}" data-tone="${only}">
        <span class="tc-mark">${classKey(only)}</span>
        <span class="tc-name">${only === 'unclassified' ? 'Unclassified' : 'Unconfirmed'}</span>
        <span class="tc-meter-cell"></span>
        <span class="tc-val">${num(n)}</span>
        <span class="tc-end">${icon('chev')}</span>
      </button>` : '';
    return `<section class="card tc-card" id="tool-classes" aria-labelledby="tc-classes-title">
      <header class="title-bar"><span class="tb-icon">${icon('permissions')}</span><h2 id="tc-classes-title">Tool classes</h2></header>
      <div class="tc-rows">${CLASSES.map(row).join('')}${c.unclassified || c.unconfirmed ? `<div class="tc-rule-line"></div>${look('unclassified', c.unclassified)}${look('unconfirmed', c.unconfirmed)}` : ''}</div>
    </section>`;
  }

  function meter(list) {
    const c = counts(list);
    const total = Math.max(1, c.total);
    const seg = (tone, n, extra = '') => n ? `<i class="tc-m${extra}" data-tone="${tone}" style="flex-grow:${n / total}"></i>` : '';
    return `<span class="tc-meter" aria-hidden="true">${CLASSES.map(k => seg(k, c[k] - c.unsureBy[k]) + seg(k, c.unsureBy[k], ' is-unsure')).join('')}${seg('unclassified', c.unclassified)}</span>`
      + (c.unclassified && S.only !== 'unclassified' ? `<span class="tc-flag" title="Unclassified" aria-label="${c.unclassified} unclassified">${num(c.unclassified)}</span>` : '<span class="tc-flag"></span>');
  }

  function toolRow(t) {
    const key = `tool:${t.tool}`;
    const open = S.openTool === t.tool;
    const own = t.permission_source === 'override';
    const dot = t.unclassified ? '<span class="tc-dot is-unclassified" title="Unclassified"></span>' : unsure(t) ? '<span class="tc-dot is-unsure" title="Unconfirmed"></span>' : '';
    return `<div class="tc-tool${open ? ' is-open' : ''}" data-tc-tool="${esc(t.tool)}" role="listitem">
      <div class="tc-row tc-trow" data-tc-key="${esc(key)}">
        <span class="tc-mark">${dot}</span>
        <button type="button" class="tc-name tc-open" data-tc-open-tool aria-expanded="${open}">${esc(toolName(t))}</button>
        ${classSeg(t.class, { none: t.unclassified, unsureNow: unsure(t), label: `${toolName(t)} class` })}
        <span class="tc-val${own ? ' is-own' : ''}" title="${esc(PERM_WORDS[t.permission] || '')}">${esc(PERM_VALUE[t.permission] || t.permission)}</span>
        <button type="button" class="tc-end tc-open" data-tc-open-tool aria-label="${esc(toolName(t))}" tabindex="-1">${endMark(key, icon('chev'))}</button>
        ${errLine(key)}
      </div>
      <div class="tc-body"${open ? '' : ' inert'}><div class="tc-inner">${open ? detail(t) : ''}</div></div>
    </div>`;
  }

  function ruleWords(r) {
    const w = r.when || {};
    const parts = [];
    if (w.arg) {
      const arg = String(w.arg).replace(/_/g, ' ');
      if (Array.isArray(w.in)) parts.push(`${arg} is ${w.in.map(String).join(' or ')}`);
      if (w.matches != null) parts.push(`${arg} matches ${w.matches}`);
      if (w.present != null) parts.push(`${arg} is ${w.present ? 'given' : 'not given'}`);
      if (!Array.isArray(w.in) && w.matches == null && w.present == null) parts.push(`${arg} is given`);
    }
    if (w.any_arg_matches) parts.push(`an argument matches ${w.any_arg_matches}`);
    if (w.recipients) parts.push({ owner_only: 'it reaches only you', others: 'it reaches someone else', none: 'it reaches no one' }[w.recipients] || `recipients are ${w.recipients}`);
    if (w.guests) parts.push('an event has a guest besides you');
    if (w.carries) parts.push(w.carries === 'nothing' ? 'it carries nothing to send' : 'it carries words or names someone');
    if (w.content) parts.push(`its ${CONTENT_WORDS[w.content] || w.content} is a ${String(CLASS_NAME[w.is] || w.is || '').toLowerCase()}`);
    const text = parts.join(' and ');
    return text ? `When ${text}` : (r.why || `Rule ${r.id}`);
  }
  function overrideChoices(t, rule) {
    const classes = rule ? new Set([rule.class]) : new Set([t.class, ...(t.rules || []).map(r => r.class)]);
    if (t.unclassified) classes.add('hard_write');
    const out = [];
    for (const c of ['hard_write', 'write']) if (classes.has(c)) for (const p of CLASS_PERMS[c]) if (!out.includes(p)) out.push(p);
    // A merge or a deploy is never always allowed, whatever is set.
    return t.kind === 'release' || rule?.kind === 'release' ? out.filter(p => p !== 'always_allow') : out;
  }
  function overrideSeg(t, rule) {
    const choices = overrideChoices(t, rule);
    if (!choices.length) return '';
    const current = rule ? rule.override : t.override;
    const attrs = `data-tc-override="${esc(t.tool)}"${rule ? ` data-tc-rule="${esc(rule.id)}"` : ''}`;
    return `<div class="tc-seg tc-perm tc-own" role="radiogroup" aria-label="Own permission">
      <button type="button" role="radio" aria-checked="${!current}" class="${!current ? 'is-on' : ''}" data-perm="" ${attrs}>From class</button>${choices.map(p => {
        const on = p === current;
        return `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'is-on' : ''}" data-perm="${p}" ${attrs}>${PERM_SEG[p]}</button>`;
      }).join('')}</div>`;
  }
  const who = by => ({ seeded: 'Seed', seed: 'Seed', console: 'You, here', '': 'Nobody yet' }[by] ?? properWords(String(by)));

  function detail(t) {
    const classLine = t.unclassified ? 'Unclassified' : `${CLASS_NAME[t.class]}${t.sure ? '' : ', unconfirmed'}`;
    const kind = KIND_WORDS[t.kind];
    const fact = (k, v) => v ? `<div class="tc-fact"><span class="tc-k">${k}</span><span class="tc-v">${v}</span></div>` : '';
    const ruleRows = (t.rules || []).map(r => {
      const key = `tool:${t.tool}#${r.id}`;
      const applied = r.class === 'read' ? 'allow' : (r.override || (S.classes[r.class] || {}).permission || CLASS_PERMS[r.class][0]);
      return `<div class="tc-rule" data-tc-rule-row="${esc(r.id)}">
        <div class="tc-row tc-rrow" data-tc-key="${esc(key)}">
          <span class="tc-mark"></span>
          <span class="tc-name tc-rname">${esc(ruleWords(r))}</span>
          ${classSeg(r.class, { label: `${ruleWords(r)} class`, rule: String(r.id) })}
          <span class="tc-val${r.override ? ' is-own' : ''}">${esc(PERM_VALUE[applied] || applied)}</span>
          <span class="tc-end">${endMark(key)}</span>
          ${errLine(key)}
        </div>
        ${r.class === 'read' ? '' : `<div class="tc-row tc-orow" data-tc-key="${esc(`own:${t.tool}#${r.id}`)}"><span class="tc-mark"></span><span class="tc-name tc-sub">Own permission</span>${overrideSeg(t, r)}<span class="tc-end">${endMark(`own:${t.tool}#${r.id}`)}</span>${errLine(`own:${t.tool}#${r.id}`)}</div>`}
      </div>`;
    }).join('');
    const ownKey = `own:${t.tool}`;
    const own = overrideSeg(t);
    return `<div class="tc-detail">
      <div class="tc-facts">
        ${fact('Does', esc(t.purpose || ''))}
        ${fact('Class', esc(classLine + (kind && !t.unclassified && t.class !== 'read' ? `, ${kind}` : '')))}
        ${fact('Permission', esc(`${PERM_WORDS[t.permission] || t.permission}, ${t.permission_why || ''}`.replace(/, $/, '')))}
        ${fact('Set by', esc(t.unclassified ? 'Nobody yet' : `${who(t.set_by)}, ${formatTime(t.set_at)}`))}
        ${fact('Tool', `<span class="tc-id">${esc(t.tool)}</span>`)}
      </div>
      ${own ? `<div class="tc-row tc-orow" data-tc-key="${esc(ownKey)}"><span class="tc-mark"></span><span class="tc-name tc-sub">Own permission</span>${own}<span class="tc-end">${endMark(ownKey)}</span>${errLine(ownKey)}</div>` : ''}
      ${ruleRows ? `<div class="tc-subhead">Rules</div>${ruleRows}` : ''}
      <div class="tc-actions">
        ${t.unclassified ? '' : `<button type="button" class="button button-quiet button-small" data-tc-unclassify="${esc(t.tool)}">Unclassify</button>`}
        <button type="button" class="button button-quiet button-small" data-tc-history="${esc(t.tool)}" aria-expanded="false">Changes</button>
      </div>
      <div class="tc-hist" data-tc-hist-for="${esc(t.tool)}" hidden></div>
    </div>`;
  }

  function groupHTML({ g, tools }, openAll) {
    const open = openAll || S.open.has(g.key);
    return `<div class="tc-group${open ? '' : ' is-folded'}" data-tc-group="${esc(g.key)}" role="listitem">
      <button type="button" class="tc-row tc-conn" data-tc-open-group aria-expanded="${open}">
        <span class="tc-mark">${mark(g)}</span>
        <span class="tc-name">${esc(g.name)}</span>
        <span class="tc-meter-cell">${meter(tools)}</span>
        <span class="tc-val">${num(tools.length)}</span>
        <span class="tc-end">${icon('chev')}</span>
      </button>
      <div class="tc-body"${open ? '' : ' inert'}><div class="tc-inner" role="list">${open ? tools.map(toolRow).join('') : ''}</div></div>
    </div>`;
  }

  function listInner() {
    const c = counts(S.tools);
    const { groups, total } = shown();
    const openAll = filtering() && total <= OPEN_ALL_UNDER;
    const segBtn = (attr, value, label, on, n) => `<button type="button" ${attr}="${value}" aria-pressed="${on}" class="${on ? 'is-on' : ''}">${label}${n != null ? ` <span class="tc-n">${num(n)}</span>` : ''}</button>`;
    return `<div class="tc-bar">
        <label class="tc-search">${icon('search')}<span class="visually-hidden">Find a tool</span><input type="search" data-tc-q value="${esc(S.q)}" autocomplete="off" spellcheck="false"></label>
        <div class="tc-seg tc-filter" role="group" aria-label="Class">${segBtn('data-tc-cls', '', 'All', !S.cls, null)}${CLASSES.map(k => segBtn('data-tc-cls', k, CLASS_NAME[k], S.cls === k, null)).join('')}</div>
        <div class="tc-seg tc-filter" role="group" aria-label="Unclassified or unconfirmed">${c.unclassified ? segBtn('data-tc-only', 'unclassified', 'Unclassified', S.only === 'unclassified', c.unclassified) : ''}${c.unconfirmed ? segBtn('data-tc-only', 'unconfirmed', 'Unconfirmed', S.only === 'unconfirmed', c.unconfirmed) : ''}</div>
      </div>
      <div class="tc-groups" role="list">${groups.length ? groups.map(x => groupHTML(x, openAll)).join('') : '<div class="tc-none">None</div>'}</div>`;
  }

  function foldCard(id, key, title, iconName, open, body) {
    return `<section class="card tc-card tc-fold${open ? '' : ' is-folded'}" id="${id}" data-tc-fold="${key}" aria-labelledby="${id}-title">
      <header class="title-bar" data-tc-toggle="${key}"><span class="tb-icon">${icon(iconName)}</span><h2 id="${id}-title">${title}</h2>
        <div class="tb-actions"><button type="button" class="icon-button fold-chev" data-tc-toggle="${key}" aria-expanded="${open}" aria-controls="${id}-body" aria-label="${title}">${icon('chev')}</button></div></header>
      <div class="tc-body" id="${id}-body"${open ? '' : ' inert'}><div class="tc-inner">${open ? body() : ''}</div></div>
    </section>`;
  }

  function changesInner() {
    if (S.changesFailed) return `<div class="tc-none is-error">${esc(S.changesFailed)}</div>`;
    if (!S.changes) return '<div class="tc-none tc-loading"></div>';
    if (!S.changes.length) return '<div class="tc-none">None</div>';
    return `<div class="tc-changes" role="list">${S.changes.map(changeRow).join('')}</div>`;
  }
  function valueWords(what, v) {
    if (v == null) return what === 'override' ? 'From class' : what === 'class' ? 'Unclassified' : '';
    if (what === 'class') return CLASS_NAME[v.class] || String(v.class || '');
    return PERM_SEG[v] || String(v);
  }
  // What a change row shows: the tool's own name and its connection (its mark and its name), or, for the permission
  // of a whole class, that class's colour key and name. A gateway from before the change rows named their tool
  // (no `tool` on the row) gets the row as it was: named from its target, marked by the class it moved to.
  function changeFacts(ch) {
    const f = changeView(ch, CLASS_NAME);
    if (f.cls) return { mark: classKey(f.cls), name: CLASS_NAME[f.cls], conn: '' };
    if (!f.named) {
      return { mark: ch.what === 'class' && ch.after ? `<span class="tc-dot" data-tone="${esc(ch.after.class)}"></span>` : '', name: targetName(ch.target), conn: '' };
    }
    const t = S.by.get(f.tool);
    const group = S.groupBy.get(f.server || '(built-in)') || { server: f.server, own: ownServer(f.server), tools: t ? [t] : [] };
    const r = f.rule ? t?.rules?.find(x => String(x.id) === f.rule) : null;
    const name = f.rule ? `${f.name}, ${r ? ruleWords(r).toLowerCase() : 'one of its rules'}` : f.name;
    return { mark: mark(group), name, conn: f.connection ? connLabel(f.server, f.connection) : (group.name || connName(f.server)) };
  }
  function changeRow(ch) {
    const before = valueWords(ch.what, ch.before);
    const after = valueWords(ch.what, ch.after);
    const kind = ch.what === 'class' ? 'Class' : ch.what === 'permission' ? 'Permission' : 'Own permission';
    const f = changeFacts(ch);
    return `<div class="tc-row tc-chrow" role="listitem" title="${esc(who(ch.by || ''))}">
      <span class="tc-mark">${f.mark}</span>
      <span class="tc-name"><span class="tc-chwhat">${esc(f.name)}</span><span class="tc-chkind">${f.conn ? `<span class="tc-chconn">${esc(f.conn)}</span>` : ''}<span>${kind}</span></span></span>
      <span class="tc-chmove"><span>${esc(before)}</span>${icon('chev')}<span>${esc(after)}</span></span>
      <span class="tc-val">${esc(relTimeShort(ch.at))}</span>
      <span class="tc-end"></span>
    </div>`;
  }
  function relTimeShort(at) {
    const s = Math.max(0, Date.now() / 1000 - Number(at || 0));
    if (s < 90) return 'now';
    if (s < 5400) return `${Math.round(s / 60)}m`;
    if (s < 129600) return `${Math.round(s / 3600)}h`;
    return `${Math.round(s / 86400)}d`;
  }

  function draw() {
    const el = host();
    if (!el) return;
    if (S.missing) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.setAttribute('aria-busy', String(!S.loaded && !S.failed));
    if (!S.loaded) {
      el.innerHTML = S.failed ? `<section class="card tc-card"><header class="title-bar"><span class="tb-icon tone-failed">${icon('permissions')}</span><h2>Tool classes</h2></header><div class="tc-none is-error">${esc(S.failed)}</div></section>` : '';
      return;
    }
    const keep = el.querySelector('[data-tc-q]') === document.activeElement;
    el.innerHTML = classesCard()
      + foldCard('tool-list', 'list', 'Tools', 'list', S.listOpen, listInner)
      + foldCard('tool-changes', 'changes', 'Tool changes', 'undo', S.changesOpen, changesInner);
    if (keep) { const q = el.querySelector('[data-tc-q]'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    if (!S.drawnAt) S.drawnAt = performance.now();
  }
  function redrawList() {
    const inner = host()?.querySelector('#tool-list > .tc-body > .tc-inner');
    if (!inner || !S.listOpen) return;
    const groups = inner.querySelector('.tc-groups');
    const { groups: list, total } = shown();
    const openAll = filtering() && total <= OPEN_ALL_UNDER;
    groups.innerHTML = list.length ? list.map(x => groupHTML(x, openAll)).join('') : '<div class="tc-none">None</div>';
    inner.querySelectorAll('[data-tc-cls]').forEach(b => { const on = b.dataset.tcCls === S.cls; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    inner.querySelectorAll('[data-tc-only]').forEach(b => { const on = b.dataset.tcOnly === S.only; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function redrawClasses() {
    const card = host()?.querySelector('#tool-classes');
    if (card) card.outerHTML = classesCard();
  }
  function redrawTool(tool) {
    const t = S.by.get(tool);
    const el = host()?.querySelector(`[data-tc-tool="${CSS.escape(tool)}"]`);
    if (!t || !el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = toolRow(t);
    const next = tmp.firstElementChild;
    // the history fold, if open, stays as it was
    const hist = el.querySelector('.tc-hist:not([hidden])');
    if (hist) { const slot = next.querySelector('.tc-hist'); slot.replaceWith(hist); next.querySelector('[data-tc-history]')?.setAttribute('aria-expanded', 'true'); }
    el.replaceWith(next);
    const g = S.groupBy.get(t.server || '(built-in)');
    const head = host()?.querySelector(`[data-tc-group="${CSS.escape(g?.key || '')}"] > .tc-conn .tc-meter-cell`);
    if (head && g) head.innerHTML = meter(filtering() ? g.tools.filter(matches) : g.tools);
  }
  function setStatus(key, type, text = '') {
    clearTimeout(S.timers.get(key));
    if (!type) S.status.delete(key); else S.status.set(key, { type, text });
    for (const row of host()?.querySelectorAll(`[data-tc-key="${CSS.escape(key)}"]`) || []) {
      const end = row.querySelector(':scope > .tc-end');
      const isTool = row.classList.contains('tc-trow');
      if (end) end.innerHTML = endMark(key, isTool ? icon('chev') : '');
      row.classList.toggle('is-error', type === 'error');
      const err = row.querySelector(':scope > .tc-err');
      if (err) err.innerHTML = type === 'error' ? `<span>${esc(text)}</span>` : '';
    }
    if (type === 'saved') S.timers.set(key, setTimeout(() => setStatus(key, ''), SAVED_FOR));
  }

  // ---- opening and closing: every fold eases open and shut, and pushes what is under it down ------------------
  function openFold(box, open, fill) {
    const body = box.querySelector(':scope > .tc-body');
    const inner = body?.querySelector(':scope > .tc-inner');
    if (!body || !inner) return;
    if (open && fill && !inner.childElementCount) {
      inner.innerHTML = fill();
      void body.offsetHeight;  // laid out while shut, so it opens from nothing
    }
    box.classList.toggle('is-folded', !open);
    box.classList.toggle('is-open', open);
    body.inert = !open;
    box.querySelectorAll(':scope > .title-bar [aria-expanded], :scope > .tc-conn, :scope > .tc-trow [data-tc-open-tool][aria-expanded]').forEach(b => b.setAttribute('aria-expanded', String(open)));
  }
  function toggleCard(key, open = null) {
    const box = host()?.querySelector(`[data-tc-fold="${key}"]`);
    if (!box) return;
    const want = open ?? box.classList.contains('is-folded');
    if (key === 'list') S.listOpen = want;
    if (key === 'changes') { S.changesOpen = want; if (want) loadChanges(); }
    openFold(box, want, key === 'list' ? listInner : changesInner);
  }
  async function loadChanges() {
    try {
      S.changes = (await api('/tools/changes?limit=200')).changes || [];
      S.changesFailed = '';
    } catch (error) { S.changesFailed = error.message; }
    const inner = host()?.querySelector('#tool-changes > .tc-body > .tc-inner');
    if (inner && S.changesOpen) inner.innerHTML = changesInner();
  }
  function toggleGroup(box) {
    const key = box.dataset.tcGroup;
    const open = box.classList.contains('is-folded');
    if (open) S.open.add(key); else S.open.delete(key);
    const g = S.groupBy.get(key);
    openFold(box, open, () => (filtering() ? g.tools.filter(matches) : g.tools).map(toolRow).join(''));
  }
  function toggleTool(box) {
    const tool = box.dataset.tcTool;
    const open = !box.classList.contains('is-open');
    const prev = S.openTool && S.openTool !== tool ? host()?.querySelector(`[data-tc-tool="${CSS.escape(S.openTool)}"]`) : null;
    if (prev) openFold(prev, false);
    S.openTool = open ? tool : '';
    const inner = box.querySelector(':scope > .tc-body > .tc-inner');
    if (open && inner) inner.innerHTML = '';
    openFold(box, open, () => detail(S.by.get(tool)));
  }

  // Go to one tool from elsewhere (the Permissions page's Always allowed list, ?tool= on the address).
  function reveal(tool) {
    S.want = tool;
    if (!S.loaded) return;
    const t = S.by.get(tool);
    S.want = null;
    if (!t) return;
    S.q = ''; S.cls = ''; S.only = '';
    S.listOpen = true;
    S.open.add(t.server || '(built-in)');
    S.openTool = tool;
    draw();
    const el = host()?.querySelector(`[data-tc-tool="${CSS.escape(tool)}"]`);
    el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function showOnly(only) {
    S.only = only; S.cls = ''; S.q = '';
    if (!S.listOpen) { S.listOpen = true; draw(); } else redrawList();
    const box = host()?.querySelector('#tool-list');
    box?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // ---- saving: each change posts at once; the row says saved, or says why not and puts the control back -------
  function pressSeg(seg, value, attr = 'data-perm') {
    seg.querySelectorAll('button').forEach(b => {
      const on = b.getAttribute(attr) === value;
      b.classList.toggle('is-on', on);
      b.classList.remove('is-unsure');
      b.setAttribute('aria-checked', String(on));
    });
  }
  async function saveClassPermission(cls, permission, seg) {
    const key = `class:${cls}`;
    const before = S.classes[cls]?.permission;
    if (before === permission) return;
    pressSeg(seg, permission);
    setStatus(key, 'saving');
    try {
      const out = await post('/tools/permission', { class: cls, permission });
      S.classes = out.classes || S.classes;
      setStatus(key, 'saved');
      // every tool that follows its class's setting now shows the new one: read the table again, quietly
      const data = await api('/tools');
      const status = new Map(S.status);
      take(data);
      S.status = status;
      for (const tool of host()?.querySelectorAll('[data-tc-tool]') || []) redrawTool(tool.dataset.tcTool);
    } catch (error) {
      pressSeg(seg, before);
      setStatus(key, 'error', error.message);
    }
  }
  async function saveClass(tool, cls, seg, ruleId) {
    const t = S.by.get(tool);
    if (!t) return;
    const key = ruleId ? `tool:${tool}#${ruleId}` : `tool:${tool}`;
    let body;
    if (ruleId) {
      const rules = (t.rules || []).map(({ override, ...r }) => (String(r.id) === ruleId ? { ...r, class: cls } : r));
      if ((t.rules || []).find(r => String(r.id) === ruleId)?.class === cls) return;
      body = { tool, rules };
    } else {
      if (!t.unclassified && t.class === cls && t.sure) return;
      body = { tool, class: cls };
    }
    const beforeSeg = [...seg.querySelectorAll('button')].map(b => [b.className, b.getAttribute('aria-checked')]);
    pressSeg(seg, cls, 'data-tc-class');
    setStatus(key, 'saving');
    try {
      const out = await post('/tools/class', body);
      if (out.tool && out.tool.tool) replaceTool(out.tool);
      if (S.changes && out.change) S.changes.unshift(out.change);
      redrawTool(tool);
      redrawClasses();
      setStatus(key, 'saved');
    } catch (error) {
      [...seg.querySelectorAll('button')].forEach((b, i) => { b.className = beforeSeg[i][0]; b.setAttribute('aria-checked', beforeSeg[i][1]); });
      setStatus(key, 'error', error.message);
    }
  }
  async function saveOverride(tool, ruleId, permission, seg) {
    const t = S.by.get(tool);
    if (!t) return;
    const key = ruleId ? `own:${tool}#${ruleId}` : `own:${tool}`;
    const rule = ruleId ? (t.rules || []).find(r => String(r.id) === ruleId) : null;
    const before = (rule ? rule.override : t.override) || '';
    if (before === permission) return;
    pressSeg(seg, permission);
    setStatus(key, 'saving');
    try {
      const out = await post('/tools/override', { tool, ...(ruleId ? { rule: ruleId } : {}), permission: permission || null });
      if (out.tool && out.tool.tool) replaceTool(out.tool);
      if (S.changes && out.change) S.changes.unshift(out.change);
      redrawTool(tool);
      setStatus(key, 'saved');
    } catch (error) {
      pressSeg(seg, before);
      setStatus(key, 'error', error.message);
    }
  }
  async function unclassify(tool, button) {
    const key = `tool:${tool}`;
    button.disabled = true;
    setStatus(key, 'saving');
    try {
      const out = await post('/tools/class/remove', { tool });
      if (out.tool && out.tool.tool) replaceTool(out.tool);
      redrawTool(tool);
      redrawClasses();
      setStatus(key, 'saved');
    } catch (error) {
      button.disabled = false;
      setStatus(key, 'error', error.message);
    }
  }
  async function toggleHistory(tool, button) {
    const box = button.closest('.tc-detail')?.querySelector('.tc-hist');
    if (!box) return;
    const open = box.hidden;
    button.setAttribute('aria-expanded', String(open));
    box.hidden = !open;
    if (!open) return;
    box.innerHTML = '<div class="tc-none tc-loading"></div>';
    try {
      const all = (await api('/tools/changes?limit=1000')).changes || [];
      const mine = all.filter(c => changeIsFor(c, tool));
      box.innerHTML = mine.length ? `<div class="tc-changes" role="list">${mine.map(changeRow).join('')}</div>` : '<div class="tc-none">None</div>';
    } catch (error) {
      box.innerHTML = `<div class="tc-none is-error">${esc(error.message)}</div>`;
    }
  }

  // ---- what a click or a keystroke does ------------------------------------------------------------------------
  let searchTimer = 0;
  function bind() {
    const el = host();
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('click', event => {
      const t = event.target;
      const perm = t.closest('[data-tc-classperm]');
      if (perm && !perm.disabled) return void saveClassPermission(perm.dataset.tcClassperm, perm.dataset.perm, perm.closest('.tc-seg'));
      const own = t.closest('[data-tc-override]');
      if (own) return void saveOverride(own.dataset.tcOverride, own.dataset.tcRule || '', own.dataset.perm, own.closest('.tc-seg'));
      const cls = t.closest('[data-tc-class]');
      if (cls) {
        const tool = cls.closest('[data-tc-tool]')?.dataset.tcTool;
        if (tool) saveClass(tool, cls.dataset.tcClass, cls.closest('.tc-seg'), cls.dataset.tcRule || '');
        return;
      }
      const look = t.closest('[data-tc-look]');
      if (look) return void showOnly(look.dataset.tcLook);
      const filter = t.closest('[data-tc-cls], [data-tc-only]');
      if (filter) {
        if (filter.hasAttribute('data-tc-cls')) S.cls = filter.dataset.tcCls;
        else S.only = S.only === filter.dataset.tcOnly ? '' : filter.dataset.tcOnly;
        return void redrawList();
      }
      const unc = t.closest('[data-tc-unclassify]');
      if (unc) return void unclassify(unc.dataset.tcUnclassify, unc);
      const hist = t.closest('[data-tc-history]');
      if (hist) return void toggleHistory(hist.dataset.tcHistory, hist);
      const toggle = t.closest('[data-tc-toggle]');
      if (toggle) return void toggleCard(toggle.dataset.tcToggle);
      const group = t.closest('[data-tc-open-group]');
      if (group) return void toggleGroup(group.closest('[data-tc-group]'));
      const row = t.closest('.tc-trow');
      if (row && !t.closest('.tc-seg, a, input')) return void toggleTool(row.closest('[data-tc-tool]'));
    });
    el.addEventListener('input', event => {
      if (!event.target.matches('[data-tc-q]')) return;
      clearTimeout(searchTimer);
      const value = event.target.value.trim().toLowerCase();
      searchTimer = setTimeout(() => { S.q = value; redrawList(); }, 90);
    });
  }

  return {
    // Draw what is known now, then read the table (once per visit to Settings).
    async refresh() { bind(); draw(); await refresh(); },
    reveal(tool) { bind(); reveal(tool); },
    // The Permissions page changed a tool's own permission (an Always rule): read again on the next visit.
    invalidate() { S.loaded = false; },
    timing: () => ({ drawnAt: S.drawnAt }),
  };
}
