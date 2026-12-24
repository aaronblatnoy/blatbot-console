// Goals as a network (2026-12-24): what is left, left to right into the goal. goalnet.js lays it out; these hold what a
// person has to be able to read off it: finished work is out of the way, a step's column says how many steps are still
// before it, the path that decides the finish is one straight line on top, nothing overlaps, nothing leaves the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NET, whatIsLeft, columnsOf, gridFor, orderNet, placeNet, uprights, hop, around, ease, between } from '../static/goalnet.js';
import { shortSpan } from '../static/goals.js';

const step = (sid, after = [], done = false) => ({ sid, after, done });
// twelve steps: three finished, five that can move, four behind them; hall, invite, send and seat decide the finish
const DINNER = [
  step('list', [], true), step('budget', [], true), step('date', ['list', 'budget'], true),
  step('hall', ['date']), step('band', ['budget']), step('menu', ['date']), step('print', ['budget']), step('photos'),
  step('invite', ['hall', 'print']), step('sign', ['band', 'hall']), step('send', ['invite']), step('seat', ['send', 'menu']),
];
const TOP = new Set(['hall', 'invite', 'send', 'seat']);

function laid(steps, width, critical = new Set(), tall = () => 52) {
  const left = whatIsLeft(steps), col = columnsOf(left.open);
  const depth = Math.max(-1, ...col.values()) + 1;
  const grid = gridFor(depth, width, { done: left.done.length > 0 });
  if (!grid) return { left, col, grid };
  const order = orderNet(left.open, col, { cols: grid.cols, critical: s => critical.has(s) });
  return { left, col, grid, order, ...placeNet(order, grid, new Map(left.open.map(s => [s.sid, tall(s.sid)]))) };
}

test('finished steps leave the drawing, and what waited on them waits on nothing', () => {
  const { open, done } = whatIsLeft(DINNER);
  assert.deepEqual(done, ['list', 'budget', 'date']);
  const hall = open.find(s => s.sid === 'hall');
  assert.deepEqual(hall.after, []);
  assert.deepEqual(hall.fed, ['date']);
});

test('a step behind a finished one still waits on the open step before it', () => {
  const { open } = whatIsLeft([step('a'), step('b', ['a'], true), step('c', ['b'])]);
  assert.deepEqual(open.find(s => s.sid === 'c').after, ['a']);
});

test('an arrow a longer path already says is not drawn', () => {
  const { open } = whatIsLeft([step('a'), step('b', ['a']), step('c', ['a', 'b'])]);
  assert.deepEqual(open.find(s => s.sid === 'c').after, ['b']);
});

test('the first column is what can move now; each column after it waits on the one before', () => {
  const col = columnsOf(whatIsLeft(DINNER).open);
  for (const sid of ['hall', 'band', 'menu', 'print', 'photos']) assert.equal(col.get(sid), 0, sid);
  assert.equal(col.get('invite'), 1); assert.equal(col.get('sign'), 1); assert.equal(col.get('send'), 2); assert.equal(col.get('seat'), 3);
});

test('a loop, or a step waiting on one that is gone, still lays out', () => {
  for (const steps of [[step('a', ['b']), step('b', ['a'])], [step('a', ['gone'])], [step('a', ['a'])]]) {
    assert.ok(laid(steps, 1200).height > 0);
  }
});

test('the path that decides the finish is the top line, straight into the goal, whatever the boxes heights', () => {
  const { at } = laid(DINNER, 1276, TOP, sid => ({ hall: 52, invite: 70, send: 88, seat: 52 })[sid] || 70);
  const mid = k => at.get(k).y + at.get(k).h / 2;
  for (const k of ['invite', 'send', 'seat', 'goal']) assert.equal(mid(k), mid('hall'), k);
  for (const [k, b] of at) if (!TOP.has(k) && k !== 'goal') assert.ok(b.y + b.h / 2 > mid('hall'), `${k} is not under the top line`);
});

test('no box lies on another and none leaves the page, at every width it is drawn at', () => {
  let drawn = 0;
  for (let width = 300; width <= 1400; width += 13) {
    const { grid, at } = laid(DINNER, width, TOP, sid => 52 + 18 * (sid.length % 3));
    if (!grid) continue;
    drawn++;
    const boxes = [...at.values()];
    for (const b of boxes) assert.ok(b.x >= 0 && b.x + b.w <= width + 0.01 && b.y >= 0, `at ${width}`);
    for (const [k, b] of at) if (!k.startsWith('lane:') && k !== 'goal') assert.ok(b.w >= NET.min, `${k} is ${b.w} wide at ${width}`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      assert.ok(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, `two boxes meet at ${width}`);
    }
  }
  assert.ok(drawn > 20);
});

test('too narrow for its columns: no drawing (the steps are rows), never a sideways scroll', () => {
  assert.equal(laid(DINNER, 360).grid, null);
});

test('goals up to three deep share one grid, so their columns and their ends line up', () => {
  const one = gridFor(1, 1276, { done: true }), three = gridFor(3, 1276, { done: true }), fresh = gridFor(2, 1276, { done: false });
  assert.deepEqual(one.x, three.x);
  assert.equal(one.end, three.end);
  assert.deepEqual(fresh.x.slice(1), three.x.slice(1));
  assert.equal(fresh.x[0], 0);
});

test('arrows cross only where the plan makes them', () => {
  // two paths side by side, given in an order that would cross them
  const { order } = laid([step('a'), step('b'), step('c', ['b']), step('d', ['a'])], 1200);
  assert.equal(order.crossings, 0);
  assert.ok(laid(DINNER, 1276, TOP).order.crossings <= 2);
});

test('several paths into one step join on one upright; two steps never share one', () => {
  const { order, at } = laid(DINNER, 1276, TOP);
  const shift = uprights(order, at);
  assert.notEqual(shift.get('invite'), shift.get('sign'));
  assert.match(hop({ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 0, w: 10, h: 10 }, 0), /^M10 5L50 5$/);
});

test('an opened step keeps lit what it waits on and what waits on it, and nothing beside', () => {
  const lit = around(whatIsLeft(DINNER).open, 'invite');
  assert.deepEqual([...lit].sort(), ['hall', 'invite', 'print', 'seat', 'send']);
});

test('a length of time is one short value', () => {
  assert.deepEqual([0.1, 0.5, 2, 24, 26.5, 428].map(shortSpan), ['6 min', '0.5 h', '2 h', '24 h', '27 h', '18 d']);
  assert.equal(shortSpan(0), ''); assert.equal(shortSpan(-3), ''); assert.equal(shortSpan(null), '');
});

test('the drawing moves on the page\'s one curve, from where it was to where it goes', () => {
  assert.equal(ease(0), 0); assert.equal(ease(1), 1);
  for (let t = 0.05; t < 1; t += 0.05) assert.ok(ease(t) > ease(t - 0.05));
  assert.ok(Math.abs(ease(0.5) - 0.9) < 0.06, `half way through it is at ${ease(0.5)}`);
  const a = new Map([['x', { x: 0, y: 0, w: 10, h: 10 }]]), b = new Map([['x', { x: 100, y: 0, w: 20, h: 10 }], ['new', { x: 5, y: 5, w: 5, h: 5 }]]);
  assert.equal(between(a, b, 0).get('x').x, 0); assert.equal(between(a, b, 1).get('x').x, 100);
  assert.deepEqual(between(a, b, 0).get('new'), b.get('new'));
});
