import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { logoFor, setPrivateLogos, loadPrivateLogos, LOGO_RULES } from '../static/logos.js';
import { readableName, changeIsFor, changeView } from '../static/tools.js';

const rootPath = new URL('../', import.meta.url).pathname;
const CLASS_NAME = { read: 'Read', write: 'Write', hard_write: 'Hard write' };
const file = url => url.replace(/^\/static\/logos\//, '').replace(/\?.*$/, '');

test('every logo a rule names is a file in static/logos', () => {
  for (const [, name] of LOGO_RULES) assert.ok(existsSync(path.join(rootPath, 'static/logos', name)), name);
});

test('each connection gets the real logo of the product it is, and a name that is none gets none', () => {
  setPrivateLogos({});
  const want = {
    apollo: 'apollo.svg', coolify: 'coolify.svg', 'coolify-acme': 'coolify.svg', brightspace: 'd2l.svg', runpod: 'runpod.svg',
    pinecone: 'pinecone.svg', greptile: 'greptile.svg', playwright: 'playwright.svg', delta: 'delta.png',
    'club-givesmart': 'givesmart.svg', 'club-monday': 'monday.png', 'club-engage': 'encoura.png', treg: 'treg.svg',
    quickbooks: 'quickbooks.svg', linear: 'linear.svg', 'twilio-docs': 'twilio.svg', 'club-instagram': 'instagram.svg',
    'club-linkedin': 'linkedin.svg', 'acme-google': 'google.svg', 'analytics-admin': 'googleanalytics.svg',
    'vercel-acme': 'vercel.svg', 'github-acme': 'github.svg', 'aws-mcp': 'aws.svg',
  };
  for (const [name, logo] of Object.entries(want)) assert.equal(file(logoFor(name)), logo, name);
  for (const name of ['acme-crm', 'pension-filings', 'apollographql-ish', 'deltas']) assert.equal(logoFor(name), '', name);
});

test('a connection named after Drive that also reads mail is the whole Google Workspace', () => {
  setPrivateLogos({});
  assert.equal(file(logoFor('school-drive', ['mcp__school-drive__search_gmail_messages', 'mcp__school-drive__list_drive_items'])), 'google.svg');
  assert.equal(file(logoFor('school-drive', ['mcp__school-drive__list_drive_items'])), 'google_drive.svg');
  assert.equal(file(logoFor('school-drive')), 'google_drive.svg');
});

test("a deployment's own logos: a name wins over everything, a prefix only after the products", () => {
  setPrivateLogos({ 'acme-crm': 'acme-crm.png', 'acme-*': 'acme.svg', 'club-google': 'club.png', bad: '../x.png', worse: 7, '*': 'all.png' });
  assert.equal(logoFor('acme-crm'), '/local/logos/acme-crm.png');
  assert.equal(logoFor('acme-ops'), '/local/logos/acme.svg');
  assert.equal(file(logoFor('acme-google')), 'google.svg');     // a product keeps its own logo over a prefix
  assert.equal(logoFor('club-google'), '/local/logos/club.png'); // a name is the deployment's own choice
  assert.equal(logoFor('bad'), '');
  assert.equal(logoFor('worse'), '');
  assert.equal(logoFor('nothing-here'), '');
  setPrivateLogos([['not', 'a map']]);
  assert.equal(logoFor('acme-crm'), '');
});

test('a missing, failed or bad map leaves the repository logos working', async () => {
  setPrivateLogos({});
  await loadPrivateLogos(async () => ({ ok: false, json: async () => ({}) }));
  await loadPrivateLogos(async () => { throw new Error('offline'); });
  await loadPrivateLogos(async () => ({ ok: true, json: async () => { throw new SyntaxError('<!doctype html>'); } }));
  assert.equal(file(logoFor('github')), 'github.svg');
  await loadPrivateLogos(async () => ({ ok: true, json: async () => ({ 'acme-*': 'acme.png' }) }));
  assert.equal(logoFor('acme-x'), '/local/logos/acme.png');
  setPrivateLogos({});
});

test('a readable tool name is kept as it is; a raw one becomes words', () => {
  assert.equal(readableName('Add comment to pending review'), 'Add comment to pending review');
  assert.equal(readableName('Get pull-request status for iOS'), 'Get pull-request status for iOS');
  assert.equal(readableName('add_comment_to_pending_review'), 'Add comment to pending review');
  assert.equal(readableName('send-email'), 'Send email');
  assert.equal(readableName('Glob'), 'Glob');
  assert.equal(readableName(''), '');
});

test('a change row names its tool and connection; a class permission names the class; an older row falls back', () => {
  const tool = 'mcp__acme-tasks__add_comment_to_pending_review';
  const row = { what: 'class', target: 'Add comment to pending review', tool, server: 'acme-tasks', connection: 'Acme tasks', rule: '' };
  assert.deepEqual(changeView(row, CLASS_NAME), { named: true, tool, rule: '', server: 'acme-tasks', connection: 'Acme tasks', name: 'Add comment to pending review' });
  assert.deepEqual(changeView({ what: 'permission', target: 'Write', tool: '' }, CLASS_NAME), { cls: 'write' });
  assert.deepEqual(changeView({ what: 'permission', target: 'Hard write' }, CLASS_NAME), { cls: 'hard_write' });
  assert.deepEqual(changeView({ what: 'permission', target: 'hard_write' }, CLASS_NAME), { cls: 'hard_write' });
  assert.deepEqual(changeView({ what: 'override', target: tool }, CLASS_NAME), { named: false });
});

test("a tool's history matches on the row's tool, so two tools of one name never share a history", () => {
  const a = 'mcp__acme-tasks__add_comment', b = 'mcp__other-tasks__add_comment';
  const rows = [
    { target: 'Add comment', tool: a, rule: '' }, { target: 'Add comment', tool: a, rule: 'r1' },
    { target: 'Add comment', tool: b, rule: '' }, { target: 'Write', tool: '' },
  ];
  assert.equal(rows.filter(c => changeIsFor(c, a)).length, 2);
  assert.equal(rows.filter(c => changeIsFor(c, b)).length, 1);
  // an older gateway: the target was the raw tool, with #rule for a rule
  assert.ok(changeIsFor({ target: a }, a));
  assert.ok(changeIsFor({ target: `${a}#r1` }, a));
  assert.ok(!changeIsFor({ target: b }, a));
});

test('the stub sends rows and changes in the gateway\'s new shape', () => {
  const src = readFileSync(path.join(rootPath, 'stub/tools_fixture.py'), 'utf8');
  for (const key of ['"tool": target', '"server": server', '"connection": connection_name(server)', '"rule": rule', '"connection": connection_name(server or "")'])
    assert.ok(src.includes(key), key);
});

let server, port;
const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const get = p => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p }, res => {
    const chunks = []; res.on('data', c => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject);
});

test('serve.py hands out the private logo map (only entries whose file is there) and the files, never a path out', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'logos-'));
  port = await freePort();
  server = spawn('python3', [rootPath + 'serve.py', String(port)], { stdio: 'ignore', env: { ...process.env, CONSOLE_SETTINGS_DIR: dir } });
  for (let i = 0; i < 60; i++) { try { await get('/'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  try {
    let r = await get('/local/logos.json');
    assert.equal(r.status, 200); assert.deepEqual(JSON.parse(r.body), {});
    mkdirSync(path.join(dir, 'logos'));
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    writeFileSync(path.join(dir, 'logos', 'acme.png'), png);
    writeFileSync(path.join(dir, 'logos.json'), JSON.stringify({ 'acme-*': 'acme.png', 'acme-crm': 'gone.png', 'x': '../serve.py' }));
    r = await get('/local/logos.json');
    assert.deepEqual(JSON.parse(r.body), { 'acme-*': 'acme.png' });
    r = await get('/local/logos/acme.png?v=1');
    assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'image/png'); assert.deepEqual(r.body, png);
    assert.match(r.headers['content-security-policy'], /default-src 'none'/);
    for (const p of ['/local/logos/gone.png', '/local/logos/..%2Flogos.json', '/local/logos/../logos.json', '/local/logos/.hidden.png'])
      assert.equal((await get(p)).status, 404, p);
    writeFileSync(path.join(dir, 'logos.json'), '{ not json');
    assert.deepEqual(JSON.parse((await get('/local/logos.json')).body), {});
  } finally { server.kill(); }
});
