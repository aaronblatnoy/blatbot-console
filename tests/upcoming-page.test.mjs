// The page of scheduled work is "Upcoming" (the owner, 2026-12-21: "Rename Timers to Upcoming", "suggestions
// shouldn't be in timers"). The word Timers is on no screen; the old address still opens the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
const arch = readFileSync(new URL('../static/architecture.js', import.meta.url), 'utf8');
const inbox = readFileSync(new URL('../static/inbox.js', import.meta.url), 'utf8');
const page = html.match(/<section id="timers"[\s\S]*?<\/section>/)[0];

test('the menu, the heading and the address say Upcoming', () => {
  assert.match(html, /<a href="\/console\/upcoming" data-route="timers">[\s\S]*?<span class="nav-text">Upcoming<\/span><\/a>/);
  assert.match(page, /<h1 id="timers-title">Upcoming<\/h1>/);
  assert.match(js, /timers: '\/console\/upcoming'/);
  assert.match(js, /timers: 'Upcoming'/);
  assert.match(js, /OLD_PATHS = \{[\s\S]*?timers: VIEW_PATHS\.timers/);
});

test('the word Timers is on no screen', () => {
  const visible = html.replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|<[^>]+>/g, ' ');
  assert.doesNotMatch(visible, /\bTimers\b/);
  assert.doesNotMatch(js, /(?:linkLabel|title): 'Timers'|\['timer', 'Timers'\]/);
  assert.doesNotMatch(arch, /title: 'Timers'/);
  assert.doesNotMatch(inbox, /'Timers'/);
});

test('suggestions are not on Upcoming; they are on Proactive', () => {
  assert.doesNotMatch(page, /suggestions-content|Suggestions/);
  const proactive = html.match(/<section id="proactive"[\s\S]*?<\/section>/)[0];
  assert.match(proactive, /id="suggestions-content"/);
});

test('New schedule is a quiet named button with its plus mark', () => {
  assert.match(page, /<button id="add-schedule" class="button button-quiet" type="button"><svg class="ic"><use href="#i-plus"\/><\/svg>New schedule<\/button>/);
});
