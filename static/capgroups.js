// The schedule form's Capabilities, sorted (owner, 2026-12-21: "capabilties somehow need to be sorted"). The
// gateway's scope registry groups every scope under the system it belongs to (GET /scopes/breakdown) and marks it
// read, write or send; the roles summary (GET /roles/summary) names each system. Nothing here maps a name by hand:
// a capability the registry places in no system goes to the last group.
import { logoFor } from './logos.js?v=tools2';

export const NO_SYSTEM = 'Not in a system';

// A system's name as a person writes it. The roles summary's label when someone wrote one; when it is only the
// registry key turned into words ("Conn leafy", "Plantiq"), the name is made from the key in this one place: the
// "conn" marker (a connection added from his Mac) dropped, each word spelled as the registry's own description of
// the system spells it when it capitalises it there ("PlantIQ", "CRM"), the first word
// capitalised. Never a list of names typed here.
const CONN = /^conn$/i;
const keyWords = key => String(key || '').split(/[_\s-]+/).filter(Boolean).filter((w, i) => !(i === 0 && CONN.test(w)));
function spelled(word, description) {
  const re = new RegExp(`(^|[^A-Za-z0-9])(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=[^A-Za-z0-9]|$)`, 'gi');
  const text = String(description || '');
  for (const m of text.matchAll(re)) {
    const w = m[2];
    if (/[A-Z]/.test(w.slice(1))) return w;                       // PlantIQ, CRM
    const before = text.slice(0, m.index + m[1].length).trim();
    if (/^[A-Z]/.test(w) && before && !/[.!?:(]$/.test(before)) return w;   // a capital that is not just a sentence's first word
  }
  return '';
}
export function systemName(key, label = '', description = '') {
  const words = keyWords(key);
  const mechanical = !label || label.toLowerCase().replace(/\s+/g, ' ') === String(key || '').toLowerCase().replace(/[_-]+/g, ' ');
  if (!mechanical) return String(label);
  return words.map((w, i) => spelled(w, description) || (i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');
}
// Two systems that are one product for two workspaces (one key is the other's with words added: "boardly" and
// "boardly_club") share the product's name; the second says which workspace after it, muted.
export function nameGroups(groups) {
  const words = new Map(groups.filter(g => g.system).map(g => [g.system, keyWords(g.system)]));
  for (const g of groups) {
    if (!g.system) continue;
    const mine = words.get(g.system);
    const base = groups.filter(o => o.system && o !== g).map(o => [o, words.get(o.system)])
      .filter(([, w]) => w.length < mine.length && w.every((x, i) => x.toLowerCase() === mine[i].toLowerCase()))
      .sort((a, b) => b[1].length - a[1].length)[0];
    if (!base) continue;
    g.workspace = mine.slice(base[1].length).map(w => spelled(w, g.description) || (w[0].toUpperCase() + w.slice(1).toLowerCase())).join(' ');
    g.baseName = base[0];
  }
  for (const g of groups) if (g.baseName) { g.name = g.baseName.name; delete g.baseName; }
  return groups;
}

// One group per system, in alphabetical order of its name (a workspace after the plain product); inside it the
// capabilities that read and those that change (write or send), each in the order the schedule API lists them.
export function capabilityGroups(options = [], breakdown = [], systems = []) {
  const placed = new Map();
  const described = new Map();
  for (const group of breakdown || []) {
    described.set(group.system, group.description || '');
    for (const scope of group.scopes || []) placed.set(scope.name, { system: group.system, kind: scope.kind });
  }
  const label = new Map((systems || []).map(s => [s.system, s.system_label]));
  const groups = new Map();
  for (const opt of options || []) {
    const at = placed.get(opt.scope);
    const key = at ? at.system : '';
    if (!groups.has(key)) groups.set(key, { system: key, description: described.get(key) || '', workspace: '',
      name: key ? systemName(key, label.get(key) || '', described.get(key) || '') : NO_SYSTEM, read: [], change: [] });
    (at && at.kind === 'read' ? groups.get(key).read : groups.get(key).change).push(opt);
  }
  const all = nameGroups([...groups.values()]);
  const named = all.filter(g => g.system).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    || (a.workspace || '').localeCompare(b.workspace || '') || a.system.localeCompare(b.system));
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
      <div class="cap-system"><span class="cap-logo">${logo ? `<img src="${esc(logo)}" alt="" loading="lazy">` : ''}</span><span class="row-who" title="${esc(g.name)}">${esc(g.name)}</span>${g.workspace ? `<i class="cap-ws">${esc(g.workspace)}</i>` : ''}</div>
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
