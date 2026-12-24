// How a goal's network is laid out (2026-12-24). Pure: no page, no colours, so tests/goals-network.test.mjs holds it.
//
// The drawing is what is LEFT, flowing left to right into the goal:
//   Done (one narrow stack) | what can move now | what waits on that | ... | the goal
// A finished step is out of the way: whatever waited on it waits on nothing, and a step behind a finished one that
// itself had an open step before it still waits on that open step (the gateway's own rule for ready). An arrow already
// said by a longer path is not drawn twice. The path that decides when the goal is finished is the top line, straight.

export const NET = { min: 148, max: 400, first: 1.25, gap: 40, gy: 10, done: 40, end: 72, small: { first: 1, gap: 26, done: 32, end: 56 }, lane: 14, round: 8, step: 7, grid: 3 };

// ---- What is left ----------------------------------------------------------------------------------------------
// steps: [{ sid, after: [sid], done }] -> { open: [{ sid, after, fed }], done: [sid] }; `fed` are the finished steps an
// open one came straight out of.
export function whatIsLeft(steps) {
  const by = new Map(steps.map(s => [s.sid, s]));
  const wait = new Map(), fed = new Map();
  for (const s of steps) {
    if (s.done) continue;
    const open = new Set(), from = new Set(), seen = new Set([s.sid]);
    const walk = (sid, first) => {
      for (const d of (by.get(sid) || {}).after || []) {
        if (!by.has(d)) continue;
        if (by.get(d).done && first) from.add(d);
        if (seen.has(d)) continue;
        seen.add(d);
        if (by.get(d).done) walk(d, false); else open.add(d);
      }
    };
    walk(s.sid, true);
    wait.set(s.sid, open); fed.set(s.sid, from);
  }
  // an arrow a longer path already says is left out
  const before = new Map();
  const behind = sid => {
    if (before.has(sid)) return before.get(sid);
    const all = new Set(); before.set(sid, all);
    for (const d of wait.get(sid) || []) { all.add(d); behind(d).forEach(x => all.add(x)); }
    return all;
  };
  const open = steps.filter(s => !s.done).map(s => {
    const direct = [...wait.get(s.sid)];
    return { sid: s.sid, after: direct.filter(d => !direct.some(e => e !== d && behind(e).has(d))), fed: [...fed.get(s.sid)] };
  });
  return { open, done: steps.filter(s => s.done).map(s => s.sid) };
}

// Each open step's column: one more than the furthest step it waits on. A loop (the gateway refuses them) ends at 0.
export function columnsOf(open) {
  const by = new Map(open.map(s => [s.sid, s])), col = new Map();
  const at = (sid, seen) => {
    if (col.has(sid)) return col.get(sid);
    if (seen.has(sid)) return 0;
    seen.add(sid);
    const v = Math.max(-1, ...by.get(sid).after.filter(d => by.has(d)).map(d => at(d, seen))) + 1;
    col.set(sid, v);
    return v;
  };
  open.forEach(s => at(s.sid, new Set()));
  return col;
}

// ---- How wide ----------------------------------------------------------------------------------------------------
// Every goal up to three deep shares one grid of columns, so the goals line up down the page; a deeper one, or a narrow
// page, takes a grid of its own. What can move now is the wider first column; with nothing finished yet it also takes the
// stack's place. Null when a box would be under NET.min: then the steps are rows (nothing scrolls sideways).
export function gridFor(depth, width, { done = false, doneOpen = false } = {}) {
  const fit = (cols, size) => {
    const end = width - size.end, units = cols - 1 + size.first + (doneOpen ? 1 : 0);
    const w = Math.min(NET.max, Math.floor((end - (doneOpen ? 0 : size.done) - (cols + 1) * size.gap) / units));
    if (w < NET.min) return null;
    const doneW = doneOpen ? w : size.done, w0 = Math.floor(w * size.first);
    const gap = (end - doneW - w0 - (cols - 1) * w) / (cols + 1);
    const second = doneW + gap + w0 + gap;
    const x0 = done ? doneW + gap : 0;
    return { cols, end, endW: size.end, doneOpen, doneW, x: [x0, ...Array.from({ length: cols - 1 }, (_, c) => second + c * (w + gap))], w: [second - gap - x0, ...Array(cols - 1).fill(w)] };
  };
  const end = width - NET.end;
  if (!depth) return end - NET.gap >= NET.min ? { cols: 0, end, endW: NET.end, doneOpen, doneW: doneOpen ? Math.min(NET.max, end - NET.gap) : NET.done, x: [], w: [] } : null;
  return (depth < NET.grid && fit(NET.grid, NET)) || fit(depth, NET) || fit(depth, NET.small);
}

// ---- Which order, down each column -------------------------------------------------------------------------------
const crossings = (cols, links) => {
  let n = 0;
  for (let c = 0; c + 1 < cols.length; c++) {
    const a = new Map(cols[c].map((k, i) => [k, i])), b = new Map(cols[c + 1].map((k, i) => [k, i]));
    const here = links.filter(l => a.has(l.from) && b.has(l.to)).map(l => [a.get(l.from), b.get(l.to)]);
    for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) if ((here[i][0] - here[j][0]) * (here[i][1] - here[j][1]) < 0) n++;
  }
  return n;
};
// Columns of keys, an arrow that passes a column holding a place in it (a lane), ordered so as few arrows cross as
// possible. rank(sid): lower is nearer the top where nothing else decides; critical(sid): held on the top line.
export function orderNet(open, col, { cols, rank = () => 0, critical = () => false } = {}) {
  const depth = Math.max(cols || 0, ...[...col.values()].map(v => v + 1), 0);
  const columns = Array.from({ length: depth }, () => []);
  const ends = new Set(open.flatMap(s => s.after));
  const links = [], routes = [], pinned = new Set();
  open.forEach(s => { columns[col.get(s.sid)].push(s.sid); if (critical(s.sid)) pinned.add(s.sid); });
  const route = (from, to, toCol) => {
    const crit = critical(from) && (to === 'goal' || critical(to));
    const keys = [from];
    for (let c = col.get(from) + 1; c < toCol; c++) {
      const lane = `lane:${from}>${to}:${c}`;
      columns[c].push(lane); keys.push(lane);
      if (crit) pinned.add(lane);
    }
    keys.push(to);
    for (let i = 0; i + 1 < keys.length; i++) links.push({ from: keys[i], to: keys[i + 1] });
    routes.push({ from, to, keys, critical: crit });
  };
  for (const s of open) for (const d of s.after) if (col.get(d) < col.get(s.sid)) route(d, s.sid, col.get(s.sid));
  for (const s of open) if (!ends.has(s.sid)) route(s.sid, 'goal', depth);
  const place = k => (pinned.has(k) ? 0 : 1);
  const rankOf = k => (k.startsWith('lane:') ? rank(k.slice(5).split('>')[0]) : rank(k));
  columns.forEach(c => c.sort((a, b) => place(a) - place(b) || rankOf(a) - rankOf(b)));
  let best = columns.map(c => [...c]), least = crossings(best, links);
  let now = best.map(c => [...c]);
  for (let sweep = 0; sweep < 12 && least > 0; sweep++) {
    const forth = sweep % 2 === 0;
    const seq = [...now.keys()];
    if (!forth) seq.reverse();
    for (const c of seq.slice(1)) {
      const beside = now[forth ? c - 1 : c + 1], at = new Map(beside.map((k, i) => [k, i]));
      const mean = new Map(now[c].map((k, i) => {
        const near = links.filter(l => (forth ? l.to : l.from) === k).map(l => at.get(forth ? l.from : l.to)).filter(v => v != null);
        return [k, near.length ? near.reduce((x, y) => x + y, 0) / near.length : i];
      }));
      const was = new Map(now[c].map((k, i) => [k, i]));
      now[c] = [...now[c]].sort((a, b) => place(a) - place(b) || mean.get(a) - mean.get(b) || was.get(a) - was.get(b));
    }
    const n = crossings(now, links);
    if (n < least) { least = n; best = now.map(c => [...c]); }
  }
  return { columns: best, routes, crossings: least };
}

// ---- How far down ------------------------------------------------------------------------------------------------
// heights: sid -> the box's height (its name whole). A box stands level with what it waits on where there is room.
export function placeNet(order, grid, heights, { doneH = 0, endH = 52 } = {}) {
  const at = new Map();
  const into = new Map();
  for (const r of order.routes) for (let i = 0; i + 1 < r.keys.length; i++) {
    if (!into.has(r.keys[i + 1])) into.set(r.keys[i + 1], []);
    into.get(r.keys[i + 1]).push({ key: r.keys[i], critical: r.critical });
  }
  const mid = k => { const b = at.get(k); return b.y + b.h / 2; };
  const want = key => {
    const from = (into.get(key) || []).filter(f => at.has(f.key));
    const crit = from.filter(f => f.critical);
    const use = crit.length ? crit : from;
    return use.length ? use.reduce((n, f) => n + mid(f.key), 0) / use.length : 0;
  };
  // the first line of every column has one middle, so a path along the top is straight whatever the boxes' heights
  const top = Math.max(endH, ...order.columns.map(c => (c.length && !c[0].startsWith('lane:') ? heights.get(c[0]) || 0 : 0))) / 2;
  order.columns.forEach((keys, c) => {
    let y = 0;
    keys.forEach((k, i) => {
      const lane = k.startsWith('lane:');
      const h = lane ? NET.lane : heights.get(k) || 52;
      const from = i === 0 ? top - h / 2 : y;
      const y0 = Math.max(from, want(k) - h / 2);
      at.set(k, { x: grid.x[c], y: y0, w: grid.w[c], h });
      y = y0 + h + (lane && (keys[i + 1] || '').startsWith('lane:') ? 0 : NET.gy);
    });
  });
  at.set('goal', { x: grid.end, y: top - endH / 2, w: grid.endW, h: endH });
  const height = Math.ceil(Math.max(doneH, ...[...at.values()].map(b => b.y + b.h)));
  return { at, height, top };
}

// ---- The arrows ---------------------------------------------------------------------------------------------------
// Straight runs with round corners. In the space between two columns every step has one upright line that all its arrows
// join, so several paths into one step read as one line in; two steps' uprights never share a place.
export function uprights(order, at, extra = []) {
  const gaps = new Map();
  const hops = [];
  for (const r of order.routes) for (let i = 0; i + 1 < r.keys.length; i++) hops.push({ from: r.keys[i], to: r.keys[i + 1] });
  for (const h of [...hops, ...extra]) {
    const a = at.get(h.from), b = at.get(h.to);
    if (!a || !b) continue;
    const gap = `${h.to === 'goal' ? 'goal' : b.x}`;
    if (!gaps.has(gap)) gaps.set(gap, []);
    gaps.get(gap).push({ to: h.to, y1: a.y + (h.dy ?? a.h / 2), y2: b.y + b.h / 2 });
  }
  const out = new Map();
  for (const list of gaps.values()) {
    const bent = list.filter(l => Math.abs(l.y1 - l.y2) >= 4);
    const targets = [...new Set(bent.map(l => l.to))].sort((p, q) => bent.find(l => l.to === p).y2 - bent.find(l => l.to === q).y2);
    // of the two ways round, the one where fewer runs pass over another step's upright
    const cost = seq => {
      const x = new Map(seq.map((t, i) => [t, i]));
      let n = 0;
      for (const run of list) for (const up of bent) {
        if (run.to === up.to) continue;
        const [lo, hi] = [Math.min(up.y1, up.y2), Math.max(up.y1, up.y2)], u = x.get(up.to), r = x.get(run.to) ?? -1;
        if (run.y1 > lo && run.y1 < hi && (r === -1 || r > u)) n++;
        if (r !== -1 && run.y2 > lo && run.y2 < hi && r < u) n++;
      }
      return n;
    };
    const back = [...targets].reverse();
    const seq = cost(back) < cost(targets) ? back : targets;
    seq.forEach((t, i) => out.set(t, (i - (seq.length - 1) / 2) * NET.step));
  }
  return out;
}
// One hop from the right edge of `a` to the left edge of `b`, its upright `shift` off the middle of the space.
export function hop(a, b, shift, dy) {
  const x1 = a.x + a.w, y1 = a.y + (dy ?? a.h / 2), x2 = b.x, y2 = b.y + b.h / 2;
  const n = v => +v.toFixed(1);
  if (Math.abs(y1 - y2) < 4) return `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`;
  const x = (x1 + x2) / 2 + shift, s = Math.sign(y2 - y1), r = Math.min(NET.round, Math.abs(y2 - y1) / 2, Math.abs(x - x1), Math.abs(x2 - x));
  return `M${n(x1)} ${n(y1)}L${n(x - r)} ${n(y1)}Q${n(x)} ${n(y1)} ${n(x)} ${n(y1 + s * r)}L${n(x)} ${n(y2 - s * r)}Q${n(x)} ${n(y2)} ${n(x + r)} ${n(y2)}L${n(x2)} ${n(y2)}`;
}

// ---- Moving --------------------------------------------------------------------------------------------------------
// The page's one curve (--f-ease, cubic-bezier(.2, .7, .2, 1)), so the drawing and the panel that pushes it move as one.
export function ease(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const at = (u, a, b) => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (at(mid, 0.2, 0.2) < t) lo = mid; else hi = mid; }
  return at((lo + hi) / 2, 0.7, 1);
}
// Every place part of the way from where it was to where it goes; one that was nowhere is at its place at once.
export function between(from, to, t) {
  const k = ease(t), mix = (a, b) => a + (b - a) * k;
  return new Map([...to].map(([key, b]) => { const a = from.get(key) || b; return [key, { x: mix(a.x, b.x), y: mix(a.y, b.y), w: mix(a.w, b.w), h: mix(a.h, b.h) }]; }));
}

// Everything a step waits on and everything that waits on it, itself included: what stays lit while it is open.
export function around(open, sid) {
  const lit = new Set([sid]);
  const by = new Map(open.map(s => [s.sid, s]));
  const back = k => ((by.get(k) || {}).after || []).forEach(d => { if (!lit.has(d)) { lit.add(d); back(d); } });
  back(sid);
  const ahead = new Set([sid]);
  for (let grew = true; grew;) { grew = false; for (const s of open) if (!ahead.has(s.sid) && s.after.some(d => ahead.has(d))) { ahead.add(s.sid); grew = true; } }
  ahead.forEach(k => lit.add(k));
  return lit;
}
