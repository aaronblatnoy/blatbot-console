import { readFileSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { spawn, spawnSync, execFile } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';

const root = new URL('../', import.meta.url);
const rootPath = root.pathname;
const html = readFileSync(new URL('index.html', root), 'utf8');
const js = readFileSync(new URL('static/console.js', root), 'utf8');
const py = (code, ...args) => spawnSync('python3', ['-c', code, ...args], { encoding: 'utf8' });
const hasPillow = py('import PIL').status === 0;

test('the page head links the icon at the console\'s own addresses, PNG first with sizes, with a version, and never at the avatar or the old logo', () => {
  const links = [...html.matchAll(/<link\s+rel="(icon|apple-touch-icon)"[^>]*>/g)].map(m => m[0]);
  assert.equal(links.length, 2, links.join('\n'));
  assert.ok(links[0].startsWith('<link rel="icon"') && links[0].includes('type="image/png"') && /sizes="64x64"/.test(links[0]), links[0]);
  assert.ok(links[0].includes('href="/favicon.png?v=2"'), links[0]);
  assert.ok(links[1].includes('sizes="180x180"') && links[1].includes('href="/apple-touch-icon.png?v=2"'), links[1]);
  assert.ok(!/avatar|brand\.svg|\/console\/api/.test(links.join('')), links.join('\n'));
  assert.ok(!/rel="[^"]*icon[^"]*"[^>]*brand\.svg/.test(html));
});

test('the script leaves the default bot\'s icon links alone and re-points them only for a bot chosen in the switcher', () => {
  const line = js.split('\n').find(l => l.includes("'#favicon, #touch-icon'"));
  assert.ok(line, 'no line touches the icon links');
  assert.match(line, /^if \(SELECTED_BOT\) /, line);
  assert.ok(line.includes('${API}/avatar'), line);
  assert.ok(!js.split('\n').some(l => l.includes('#favicon') && !l.startsWith('if (SELECTED_BOT)')), 'an unguarded line rewrites the icon');
});

let server, port, iconDir;
const get = (method, p) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method }, res => {
    const chunks = []; res.on('data', c => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  });
  req.on('error', reject); req.end();
});
const PATHS = ['/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png'];

before(async () => {
  iconDir = mkdtempSync(path.join(os.tmpdir(), 'tab-icon-'));
  port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  server = spawn('python3', [rootPath + 'serve.py', String(port)], { stdio: 'ignore', env: { ...process.env, ICON_DIR: path.join(iconDir, 'icons') } });
  for (let i = 0; i < 60; i++) {
    try { if ((await get('GET', '/console/')).status === 200) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('serve.py did not start');
});
after(() => server?.kill());

test('a missing icon file is a 404 with no body, never the page, for GET and HEAD', async () => {
  for (const p of PATHS) for (const method of ['GET', 'HEAD']) {
    const r = await get(method, p + '?v=2');
    assert.equal(r.status, 404, `${method} ${p}`);
    assert.equal(r.body.length, 0, `${method} ${p}`);
    assert.ok(!(r.headers['content-type'] || '').includes('html'), `${method} ${p}`);
  }
});

test('with no picture in the icon folder, /static/brand.svg is the file in the repo, revalidated', async () => {
  const r = await get('GET', '/static/brand.svg');
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'image/svg+xml');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.ok(r.headers.etag);
  assert.deepEqual(r.body, readFileSync(new URL('static/brand.svg', root)));
});

test('the four root icon paths return their image with its type and no-cache plus a validator, never HTML; HEAD has no body', async () => {
  const dir = path.join(iconDir, 'icons'); // the server reads the folder on every request, so files may appear later
  const fake = { 'favicon.ico': Buffer.from([0, 0, 1, 0, 1, 0]), 'favicon.png': Buffer.from('png-64'), 'apple-touch-icon.png': Buffer.from('png-180') };
  (await import('node:fs')).mkdirSync(dir, { recursive: true });
  for (const [n, b] of Object.entries(fake)) writeFileSync(path.join(dir, n), b);
  const want = { '/favicon.ico': ['image/x-icon', fake['favicon.ico']], '/favicon.png': ['image/png', fake['favicon.png']],
    '/apple-touch-icon.png': ['image/png', fake['apple-touch-icon.png']], '/apple-touch-icon-precomposed.png': ['image/png', fake['apple-touch-icon.png']] };
  for (const [p, [type, bytes]] of Object.entries(want)) {
    for (const q of ['', '?v=2']) {
      const g = await get('GET', p + q);
      assert.equal(g.status, 200, p); assert.equal(g.headers['content-type'], type, p);
      assert.equal(g.headers['cache-control'], 'no-cache', p); assert.ok(g.headers.etag, p); assert.deepEqual(g.body, bytes, p);
      const h = await get('HEAD', p + q);
      assert.equal(h.status, 200, p); assert.equal(h.headers['content-type'], type, p);
      assert.equal(h.headers['content-length'], String(bytes.length), p); assert.equal(h.body.length, 0, p);
    }
  }
});

test('with a picture in the icon folder, /static/brand.svg is an SVG that embeds its bytes, follows changes, and revalidates', async () => {
  const dir = path.join(iconDir, 'icons');
  const png = Buffer.from('png-180');
  const g = await get('GET', '/static/brand.svg');
  assert.equal(g.status, 200);
  assert.equal(g.headers['content-type'], 'image/svg+xml');
  assert.equal(g.headers['cache-control'], 'no-cache');
  assert.ok(g.headers.etag);
  const text = g.body.toString();
  assert.match(text, /^<svg [^>]*viewBox="0 0 256 256"/);
  assert.ok(text.includes('data:image/png;base64,' + png.toString('base64')), text.slice(0, 300));
  assert.equal((await get('HEAD', '/static/brand.svg')).body.length, 0);
  // a revalidation with the validator is a 304; a changed picture is a new body and validator
  const same = await new Promise((resolve, reject) => { const q = http.request({ host: '127.0.0.1', port, path: '/static/brand.svg', headers: { 'If-None-Match': g.headers.etag } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); q.on('error', reject); q.end(); });
  assert.equal(same, 304);
  writeFileSync(path.join(dir, 'apple-touch-icon.png'), Buffer.from('png-180-new-picture'));
  const g2 = await get('GET', '/static/brand.svg');
  assert.notEqual(g2.headers.etag, g.headers.etag);
  assert.ok(g2.body.toString().includes(Buffer.from('png-180-new-picture').toString('base64')));
});

test('any other unknown path still returns the page', async () => {
  for (const p of ['/console/overview', '/console/w/Anything', '/robots.txt']) {
    const r = await get('GET', p);
    assert.equal(r.status, 200, p);
    assert.ok(r.headers['content-type'].includes('text/html') && r.body.toString().includes('<title>'), p);
  }
});

test('serve.py still imports only the standard library', () => {
  const src = readFileSync(new URL('serve.py', root), 'utf8');
  const mods = [...src.matchAll(/^\s*(?:import|from)\s+([\w.]+)/gm)].map(m => m[1].split('.')[0]);
  const std = new Set(['__future__', 'base64', 'gzip', 'http', 'json', 'os', 'pathlib', 'sys']);
  assert.deepEqual(mods.filter(m => !std.has(m)), []);
  assert.ok(!/urllib|socket|requests|aiohttp/.test(src), 'serve.py must never call the gateway');
});

test('the tool writes the three files from a picture, square and the right sizes, and leaves them alone when the fetch fails', { skip: !hasPillow && 'Pillow not installed' }, async () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'tab-icon-tool-'));
  const jpg = path.join(work, 'picture.jpg');
  assert.equal(py('from PIL import Image; import sys; Image.new("RGB",(300,200),(30,90,200)).save(sys.argv[1],"JPEG")', jpg).status, 0);
  const picture = readFileSync(jpg);
  const gw = http.createServer((req, res) => {
    if (req.url === '/avatar') { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); res.end(picture); }
    else if (req.url === '/svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg"/>'); }
    else { res.writeHead(503); res.end(); }
  });
  await new Promise(r => gw.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${gw.address().port}`;
  const out = path.join(work, 'icons');
  // async: the made-up gateway lives in this process, so it must be free to answer while the tool runs
  const exec = (args, env = process.env) => new Promise(resolve => execFile('python3', [rootPath + 'tools/refresh-tab-icon.py', ...args], { encoding: 'utf8', env }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));
  const run = url => exec([url, '--out', out]);
  try {
    const ok = await run(base + '/avatar');
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(readdirSync(out).sort(), ['apple-touch-icon.png', 'favicon.ico', 'favicon.png']); // no temp files left
    const probe = py('import sys; from PIL import Image; d=sys.argv[1]; r=[]\nfor n in ("favicon.png","apple-touch-icon.png"):\n  i=Image.open(d+"/"+n); r.append((i.format,)+i.size)\ni=Image.open(d+"/favicon.ico"); r.append((i.format,sorted(i.info["sizes"])))\nprint(r)', out);
    assert.equal(probe.stdout.trim(), "[('PNG', 64, 64), ('PNG', 180, 180), ('ICO', [(16, 16), (32, 32), (48, 48)])]", probe.stderr);
    const before = ['favicon.ico', 'favicon.png', 'apple-touch-icon.png'].map(n => readFileSync(path.join(out, n)));
    for (const bad of [base + '/down', base + '/svg', 'http://127.0.0.1:1/avatar']) {
      const r = await run(bad);
      assert.equal(r.status, 1, bad);
      ['favicon.ico', 'favicon.png', 'apple-touch-icon.png'].forEach((n, i) => assert.deepEqual(readFileSync(path.join(out, n)), before[i], `${bad} ${n}`));
    }
    assert.equal((await exec(['--out', out], { ...process.env, AVATAR_URL: '' })).status, 1); // no address: nothing written
  } finally { gw.close(); }
});

test('no literal address and no image file in the repo for the icon', () => {
  const tool = readFileSync(new URL('tools/refresh-tab-icon.py', root), 'utf8');
  assert.ok(!/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(tool));
  const unit = readFileSync(new URL('systemd/blatbot-console-tab-icon.service', root), 'utf8');
  assert.ok(!/\b(?!100\.x)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(unit), 'unit must carry no literal address');
  assert.ok(readFileSync(new URL('.gitignore', root), 'utf8').split('\n').includes('/icons/'));
});
