import { mkdtempSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { kindIcon, setExtraRules, loadExtraRules, parseExtraRules } from '../static/iconrules.js';

const rootPath = new URL('../', import.meta.url).pathname;

test('with no extra rules the built-in rules decide, and an unknown name is a plug', () => {
  setExtraRules([]);
  assert.equal(kindIcon('Gmail inbox'), 'mail');
  assert.equal(kindIcon('analytics-mcp'), 'chart');
  assert.equal(kindIcon('crm-tool'), 'people');
  assert.equal(kindIcon('zzz-unknown'), 'plug');
});

test('extra rules are tried before the built-in rules, in the order given', () => {
  setExtraRules([['^acme-data', 'chart'], ['acme', 'people'], ['mail', 'files']]);
  assert.equal(kindIcon('acme-data-feed'), 'chart');   // the first extra rule
  assert.equal(kindIcon('acme-workspace'), 'people');  // the second, where no built-in rule matches
  assert.equal(kindIcon('acme mail'), 'people');       // an extra rule beats the built-in mail rule
  assert.equal(kindIcon('plain mail'), 'files');
  assert.equal(kindIcon('calendar'), 'calendar');      // untouched names keep the built-in rule
  setExtraRules([]);
});

test('a bad list, a bad pair or a bad pattern is skipped and the rest still work', () => {
  assert.deepEqual(parseExtraRules(null), []);
  assert.deepEqual(parseExtraRules({ a: 1 }), []);
  const rules = parseExtraRules([['(', 'chart'], ['ok', 'Not An Icon'], ['ok', 7], 'x', ['good', 'chart']]);
  assert.equal(rules.length, 1);
  setExtraRules([['(', 'chart'], ['good', 'files']]);
  assert.equal(kindIcon('good thing'), 'files');
  assert.equal(kindIcon('gmail'), 'mail');
  setExtraRules([]);
});

test('a missing file, a failed fetch or an answer that is not JSON leaves the built-in rules working', async () => {
  setExtraRules([]);
  await loadExtraRules(async () => ({ ok: false, status: 404, json: async () => [] }));
  await loadExtraRules(async () => { throw new Error('offline'); });
  await loadExtraRules(async () => ({ ok: true, json: async () => { throw new SyntaxError('<!doctype html>'); } }));
  await loadExtraRules(async () => ({ ok: true, json: async () => 'not a list' }));
  assert.equal(kindIcon('gmail'), 'mail');
  assert.equal(kindIcon('acme-data-feed'), 'plug');
  await loadExtraRules(async () => ({ ok: true, json: async () => [['acme-data', 'chart']] }));
  assert.equal(kindIcon('acme-data-feed'), 'chart');
  assert.equal(kindIcon('gmail'), 'mail');
  setExtraRules([]);
});

test('names ending in -admin get the web icon', () => {
  setExtraRules([]);
  for (const name of ['acme-admin', 'acme_admin', 'club-admin tools', 'sample-admin']) assert.equal(kindIcon(name), 'web', name);
  assert.equal(kindIcon('administrator-notes'), 'notes');
});

let server, port;
const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const get = p => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p }, res => {
    const chunks = []; res.on('data', c => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
  }).on('error', reject);
});
async function serveWith(settingsDir) {
  port = await freePort();
  server = spawn('python3', [rootPath + 'serve.py', String(port)], { stdio: 'ignore', env: { ...process.env, CONSOLE_SETTINGS_DIR: settingsDir } });
  for (let i = 0; i < 60; i++) { try { await get('/'); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('serve.py did not start');
}

test('serve.py answers the private icon rules file, [] when it is absent or not a list, never the page', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'icon-rules-'));
  await serveWith(dir);
  try {
    let r = await get('/local/icon-rules.json');
    assert.equal(r.status, 200); assert.match(r.headers['content-type'], /application\/json/); assert.deepEqual(JSON.parse(r.body), []);
    writeFileSync(path.join(dir, 'icon-rules.json'), JSON.stringify([['acme-data', 'chart']]));
    r = await get('/local/icon-rules.json');
    assert.deepEqual(JSON.parse(r.body), [['acme-data', 'chart']]);
    writeFileSync(path.join(dir, 'icon-rules.json'), '{ not json');
    assert.deepEqual(JSON.parse((await get('/local/icon-rules.json')).body), []);
    writeFileSync(path.join(dir, 'icon-rules.json'), '{"a": 1}');
    assert.deepEqual(JSON.parse((await get('/local/icon-rules.json')).body), []);
  } finally { server.kill(); }
});

import { originIconFor } from '../static/goals.js';
test('a goal whose origin is the owner\'s first name shows the person icon, case-insensitively', () => {
  assert.equal(originIconFor('Sam', 'sam'), 'user');
  assert.equal(originIconFor('SAM', 'Sam'), 'user');
  assert.equal(originIconFor('sam', ''), 'check');
  assert.equal(originIconFor('proposed', 'Sam'), 'auto');
  assert.equal(originIconFor('owner', ''), 'user');
  assert.equal(originIconFor('unknown', 'Sam'), 'check');
});
