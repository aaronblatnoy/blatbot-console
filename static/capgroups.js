// The schedule form's Capabilities, sorted (owner, 2026-12-21: "capabilties somehow need to be sorted"). The
// gateway's scope registry groups every scope under the system it belongs to (GET /scopes/breakdown) and marks it
// read, write or send; the roles summary (GET /roles/summary) names each system. Nothing here maps a name by hand:
// a capability the registry places in no system goes to the last group.
import { logoFor, properWords } from './logos.js?v=tools2';

export const NO_SYSTEM = 'Not in a system';

// One group per system, in alphabetical order of its name; inside it the capabilities that read and those that
// change (write or send), each in the order the schedule API lists them.
export function capabilityGroups(options = [], breakdown = [], systems = []) {
  const placed = new Map();
  for (const group of breakdown || []) for (const scope of group.scopes || []) placed.set(scope.name, { system: group.system, kind: scope.kind });
  const label = new Map((systems || []).map(s => [s.system, s.system_label]));
  const groups = new Map();
  for (const opt of options || []) {
    const at = placed.get(opt.scope);
    const key = at ? at.system : '';
    if (!groups.has(key)) groups.set(key, { system: key, name: key ? (label.get(key) || properWords(key)) : NO_SYSTEM, read: [], change: [] });
    (at && at.kind === 'read' ? groups.get(key).read : groups.get(key).change).push(opt);
  }
  const all = [...groups.values()];
  const named = all.filter(g => g.system).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.system.localeCompare(b.system));
  return [...named, ...all.filter(g => !g.system)];
}

// The logo of the system's product where the console has one; otherwise no mark (never a made-up one).
export function systemLogo(group) {
  return group.system ? (logoFor(group.system) || logoFor(group.name)) : '';
}

// The section: "Read" and "Change" headed once at the top; one block per system, its name and logo on the left,
// its read and change capabilities side by side. A label longer than its cell is fitted on a whole word by the page
// and shown whole on hover (its title).
export function capabilitiesHTML(groups, selected, esc) {
  const box = opt => `<label class="scope-option cap-item" title="${esc(opt.label)}"><input type="checkbox" name="capabilities" value="${esc(opt.scope)}"${selected.has(opt.scope) ? ' checked' : ''}><span class="row-title">${esc(opt.label)}</span></label>`;
  const rows = groups.map(g => {
    const logo = systemLogo(g);
    return `<div class="cap-group" data-system="${esc(g.system)}">
      <div class="cap-system"><span class="cap-logo">${logo ? `<img src="${esc(logo)}" alt="" loading="lazy">` : ''}</span><span class="row-who" title="${esc(g.name)}">${esc(g.name)}</span></div>
      <div class="cap-col">${g.read.map(box).join('')}</div>
      <div class="cap-col">${g.change.map(box).join('')}</div>
    </div>`;
  }).join('');
  return `<div class="cap-table"><div class="cap-head"><span></span><span>Read</span><span>Change</span></div>${rows}</div>`;
}

// What the form posts: the ticked capabilities in the order the schedule API lists them, whatever order the
// groups draw them in.
export function inListOrder(ticked, options = []) {
  const at = new Map((options || []).map((o, i) => [o.scope, i]));
  return [...ticked].sort((a, b) => (at.get(a) ?? 1e9) - (at.get(b) ?? 1e9));
}
