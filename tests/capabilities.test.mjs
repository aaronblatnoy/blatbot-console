// The schedule form's Capabilities, sorted (owner, 2026-12-21: "capabilties somehow need to be sorted"): one group
// per system of the gateway's scope registry, Read and Change side by side, the same post as before. Made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capabilityGroups, capabilitiesHTML, inListOrder, systemLogo, NO_SYSTEM } from '../static/capgroups.js';

const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
const OPTIONS = [
  { scope: 'garden_write', label: 'change the garden planner' },
  { scope: 'tg_read', label: 'read your Telegram chats' },
  { scope: 'garden_read', label: 'read the garden planner' },
  { scope: 'tg_send', label: 'send from your Telegram account' },
  { scope: 'loose_one', label: 'something the registry does not place' },
];
const BREAKDOWN = [
  { system: 'telegram_account', scopes: [{ name: 'tg_read', kind: 'read' }, { name: 'tg_send', kind: 'send' }] },
  { system: 'garden', scopes: [{ name: 'garden_read', kind: 'read' }, { name: 'garden_write', kind: 'write' }] },
];
const SYSTEMS = [{ system: 'telegram_account', system_label: 'Telegram account' }, { system: 'garden', system_label: 'Garden planner' }];

test('one group per registry system, alphabetical by its name, the unplaced last', () => {
  const groups = capabilityGroups(OPTIONS, BREAKDOWN, SYSTEMS);
  assert.deepEqual(groups.map(g => g.name), ['Garden planner', 'Telegram account', NO_SYSTEM]);
  assert.deepEqual(groups[0].read.map(o => o.scope), ['garden_read']);
  assert.deepEqual(groups[0].change.map(o => o.scope), ['garden_write']);
  assert.deepEqual(groups[1].change.map(o => o.scope), ['tg_send']);
  assert.deepEqual(groups[2].change.map(o => o.scope), ['loose_one']);
});

test('the grouping comes from the registry, never from the words of a label', () => {
  const src = readFileSync(new URL('../static/capgroups.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /label\)\.(?:match|test)|\.label\.(?:includes|startsWith|match)|\/\^?read/);
  const noRegistry = capabilityGroups(OPTIONS, [], []);
  assert.deepEqual(noRegistry.map(g => g.name), [NO_SYSTEM]);
});

test('Read and Change headed once; every box keeps its name, value and tick', () => {
  const html = capabilitiesHTML(capabilityGroups(OPTIONS, BREAKDOWN, SYSTEMS), new Set(['tg_send']), esc);
  assert.equal((html.match(/<span>Read<\/span>/g) || []).length, 1);
  assert.equal((html.match(/<span>Change<\/span>/g) || []).length, 1);
  assert.equal((html.match(/name="capabilities"/g) || []).length, OPTIONS.length);
  assert.match(html, /value="tg_send" checked/);
  assert.doesNotMatch(html, /value="tg_read" checked/);
  assert.match(html, /title="send from your Telegram account"/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\(\d+\)|\b\d+ (capabilities|scopes)\b/);
});

test('a system carries its product logo where the console has one, and none made up', () => {
  assert.match(systemLogo({ system: 'telegram_account', name: 'Telegram account' }), /telegram\.svg/);
  assert.equal(systemLogo({ system: 'garden', name: 'Garden planner' }), '');
});

test('the form posts the ticked capabilities in the order it always did', () => {
  assert.deepEqual(inListOrder(['tg_send', 'garden_write', 'tg_read'], OPTIONS), ['garden_write', 'tg_read', 'tg_send']);
  const src = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
  assert.match(src, /const scopes = inListOrder\(data\.getAll\('capabilities'\), state\.capabilityOptions\);/);
});

test('no capability label wraps', () => {
  const css = readFileSync(new URL('../static/capabilities.css', import.meta.url), 'utf8');
  assert.match(css, /\.cap-item \.row-title \{[^}]*white-space: nowrap/);
  assert.match(css, /\.cap-system \.row-who \{[^}]*white-space: nowrap/);
});

test('a fitted label never ends inside a bracket it does not close', () => {
  const duet = readFileSync(new URL('../static/duet.js', import.meta.url), 'utf8');
  assert.match(duet, /cut\.split\('\('\)\.length > cut\.split\('\)'\)\.length/);
});

test('a system is named as a person writes it: no "conn" marker, the product\'s own capitals from its description', async () => {
  const { systemName, capabilityGroups: groupsOf } = await import('../static/capgroups.js');
  assert.equal(systemName('conn_leafy', 'Conn leafy', 'Leafy (an MCP server added from the Mac): plants'), 'Leafy');
  assert.equal(systemName('plantiq', 'Plantiq', 'PlantIQ: soil data for gardens'), 'PlantIQ');
  assert.equal(systemName('seed_crm', 'Seed crm', 'The Seed CRM for the garden club'), 'Seed CRM');
  assert.equal(systemName('garden_files', 'Garden files', 'Files in the shed. Garden plans live here'), 'Garden files', 'a word capitalised only because it starts a sentence keeps lower case');
  assert.equal(systemName('garden_planner', 'The garden planner', ''), 'The garden planner', 'a label someone wrote is kept');
  const opts = [{ scope: 'a', label: 'read the main board' }, { scope: 'b', label: 'read the club board' }];
  const bd = [{ system: 'boardly', description: 'Boardly boards', scopes: [{ name: 'a', kind: 'read' }] },
    { system: 'boardly_club', description: 'The Club workspace of Boardly', scopes: [{ name: 'b', kind: 'read' }] }];
  const g = groupsOf(opts, bd, [{ system: 'boardly', system_label: 'Boardly' }, { system: 'boardly_club', system_label: 'Boardly club' }]);
  assert.deepEqual(g.map(x => [x.name, x.workspace]), [['Boardly', ''], ['Boardly', 'Club']]);
  assert.match(capabilitiesHTML(g, new Set(), esc), /<span class="row-who" title="Boardly">Boardly<\/span><i class="cap-ws">Club<\/i>/);
  const src = readFileSync(new URL('../static/capgroups.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\[\s*'[a-z]+'\s*,\s*'[a-z]+'/, 'no hand-made list of names');
});
