// A status he sees is the truth right now (the owner, 2026-12-21: "this stuff has to get CONSTANTLY UPDATED.
// if i approve a task, it has to read as approved."). Every page that shows a status re-reads when a record
// it shows changes. LIVE_PAGES (console.js) names each such page, the function that reads it again and the
// events it hears; ROUTE_EVENTS names the events told when a record behind each API route changes. This test
// fails when a page reads a route whose events it does not hear, or when connectEvents does not wire the table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
const table = name => Function(`return ${js.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n\\});`))[1]}`)();
const ROUTE_EVENTS = table('ROUTE_EVENTS');
const LIVE_PAGES = table('LIVE_PAGES');

// The body of a top-level function in console.js.
function body(name) {
  const start = js.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `no function ${name}`);
  const end = js.indexOf('\n}\n', start);
  return js.slice(start, end);
}
// The routes a refresh reads: its own api('/...') calls and those of the console functions it calls.
function routes(name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  seen.add(name);
  const text = body(name);
  const out = new Set([...text.matchAll(/\bapi\('(\/[a-z/.-]+)/g)].map(m => m[1].replace(/\?.*$/, '')));
  for (const [, called] of text.matchAll(/\b(refresh[A-Z]\w*)\(/g)) {
    if (called !== name && js.search(new RegExp(`\\n(?:async )?function ${called}\\(`)) >= 0) for (const r of routes(called, seen)) out.add(r);
  }
  return out;
}

test('every page that shows a status hears the events of every route it reads', () => {
  const missing = [];
  for (const [page, on] of Object.entries(LIVE_PAGES)) {
    const reads = new Set(Object.values(on).flatMap(fn => [...routes(fn)]));
    for (const route of reads) {
      for (const event of ROUTE_EVENTS[route] || []) {
        if (!on[event]) missing.push(`${page} reads ${route} but does not hear ${event}`);
        else if (!routes(on[event]).has(route)) missing.push(`${page} hears ${event} but ${on[event]} does not read ${route} again`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('every route a status page reads is in the route table', () => {
  const unknown = [];
  for (const [page, on] of Object.entries(LIVE_PAGES)) for (const fn of Object.values(on)) for (const route of routes(fn)) if (!(route in ROUTE_EVENTS)) unknown.push(`${page}: ${route}`);
  assert.deepEqual(unknown, []);
});

test('the pages that show a status are all in the table', () => {
  for (const page of ['overview', 'approvals', 'runs', 'inbox', 'outbox', 'timers']) assert.ok(page in LIVE_PAGES, page);
});

test('connectEvents wires the table', () => {
  const wire = body('connectEvents');
  assert.match(wire, /wireLivePages\(source\)/);
  const wiring = body('wireLivePages');
  for (const fn of new Set(Object.values(LIVE_PAGES).flatMap(Object.values))) assert.match(wiring, new RegExp(`\\b${fn}\\b`), fn);
});

test('Upcoming re-reads on a schedule, a follow-up and a request change', () => {
  assert.deepEqual(LIVE_PAGES.timers, { 'schedules.changed': 'refreshSchedules', 'followups.changed': 'refreshFollowups', 'request.state_changed': 'refreshFollowups' });
});

test('a schedule approved anywhere makes an open Upcoming page read its schedules again, once per burst', async () => {
  const src = js.slice(js.indexOf('const liveTimers = new Map();'), js.indexOf('function connectEvents() {'));
  const calls = [];
  const names = ['refreshHome', 'refreshApprovals', 'refreshActivity', 'refreshMessages', 'refreshSchedules', 'refreshFollowups', 'refreshInbox', 'proofChanged'];
  const stubs = Object.fromEntries(names.map(n => [n, () => calls.push(n)]));
  const state = { activeView: 'timers', invalidated: {} };
  const invalidateView = (view, refresh) => { state.invalidated[view] = true; if (state.activeView === view) refresh(); };
  const wire = Function('LIVE_PAGES', 'invalidateView', 'invalidateHome', ...names, `${src}; return wireLivePages;`)(
    LIVE_PAGES, invalidateView, () => calls.push('home'), ...names.map(n => stubs[n]));
  const listeners = {};
  wire({ addEventListener: (event, fn) => { (listeners[event] ||= []).push(fn); } });
  for (let i = 0; i < 3; i++) listeners['schedules.changed'].forEach(fn => fn());
  listeners['followups.changed'].forEach(fn => fn());
  await new Promise(r => setTimeout(r, 400));
  assert.equal(calls.filter(c => c === 'refreshSchedules').length, 1);
  assert.equal(calls.filter(c => c === 'refreshFollowups').length, 1);
  assert.ok(state.invalidated.approvals && calls.includes('home'));
});
