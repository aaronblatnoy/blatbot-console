// No tracked file carries a personal detail: the repository is public (the same rules as Blatbot's
// tests/test_no_personal_details.py).
//
// A line fails when it holds an email address on a real domain (example.com, example.org, example.net,
// example.edu and the .example, .test, .invalid and .localhost names are not real), a phone number outside the
// 555 range on a line about phones, a private or tailnet IP address, a home folder path with a real-looking
// user name, a key or token in a real provider's shape that does not say it is made up, or a tailnet machine
// name; and, when a private term list exists on this machine (BLATBOT_PERSONAL_TERMS, default
// ~/.config/blatbot/personal-terms.txt: one regular expression per line), a line that matches any of its terms.
// File and folder names are held to the same rules. A failure names the file, the line and the kind, never
// what matched. A third-party line that only looks like one of these is listed in
// tests/personal_details_allowlist.txt by file, kind and the first 12 hex digits of sha1 of the stripped line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWLIST = join(ROOT, 'tests', 'personal_details_allowlist.txt');

const OK_DOMAIN = /(^|\.)(example\.(com|org|net|edu)|[a-z0-9-]+\.(example|test|invalid|localhost)|example|test|invalid|localhost)$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
const PHONE = /(?<![\d.])(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ .-]?(\d{3})[ .-]?(\d{4})(?![\d.])/g;
const ABOUT_PHONES = /phone|tel|sms|\+1|call|text|whatsapp|imessage|number/i;
const IP = /\b(?:100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|192\.168|10\.\d{1,3})\.\d{1,3}\.\d{1,3}\b/;
const HOME = /\/(?:Users|home)\/(?!USER\b|user\b|you\b|me\b|runner\b|example\b|\$|\{|<|\*|~)[A-Za-z0-9._-]+/;
const SECRET = /(?<![A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|sk_live_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|\d{8,10}:AA[A-Za-z0-9_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/g;
const MADE_UP = /fake|testonly|example|abcdefgh|1234567890|0000000000|x{8}/i;
const HOST = /\b[a-z0-9-]+\.(?:tail[0-9a-f]{4,}\.)?ts\.net\b/i;

function terms() {
  const path = (process.env.BLATBOT_PERSONAL_TERMS || '~/.config/blatbot/personal-terms.txt').replace(/^~/, homedir());
  if (!existsSync(path) || !statSync(path).isFile()) return [];
  return readFileSync(path, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => toJs(l));
}

// The private list is written for Python's re (inline flags, lookbehinds); JavaScript reads the same patterns.
function toJs(pattern) {
  return new RegExp(pattern.replace(/^\(\?i\)/, ''), 'i');
}

export function lineHash(line) {
  return createHash('sha1').update(line.trim(), 'utf8').digest('hex').slice(0, 12);
}

export function kinds(line, termList) {
  line = line.replace(/\\[ntr]/g, ' ');
  const out = [];
  if (termList.some((t) => t.test(line))) out.push('term');
  if ([...line.matchAll(EMAIL)].some((m) => !OK_DOMAIN.test(m[1]))) out.push('email');
  if (ABOUT_PHONES.test(line) && [...line.matchAll(PHONE)].some((m) => m[1] !== '555' && m[2] !== '555')) out.push('phone');
  if (IP.test(line)) out.push('ip');
  if (HOME.test(line)) out.push('home-path');
  if ([...line.matchAll(SECRET)].some((m) => !MADE_UP.test(m[0]))) out.push('secret');
  if (HOST.test(line)) out.push('host');
  return out;
}

function allowed() {
  const out = new Set();
  if (!existsSync(ALLOWLIST)) return out;
  for (const raw of readFileSync(ALLOWLIST, 'utf8').split('\n')) {
    const parts = raw.split('#')[0].trim().split(/\s+/);
    if (parts.length === 3) out.add(parts.join(' '));
  }
  return out;
}

function tracked() {
  return execFileSync('git', ['-C', ROOT, 'ls-files', '-z']).toString('utf8').split('\0').filter(Boolean);
}

function text(rel) {
  const buf = readFileSync(join(ROOT, rel));
  if (buf.subarray(0, 8000).includes(0)) return null;
  const s = buf.toString('utf8');
  return s.includes('�') ? null : s;
}

test('no tracked file holds a personal detail', () => {
  const list = terms(), ok = allowed(), found = [];
  for (const rel of tracked()) {
    if (!existsSync(join(ROOT, rel)) || !statSync(join(ROOT, rel)).isFile()) continue;
    const body = text(rel);
    if (body === null) continue;
    body.split('\n').forEach((line, i) => {
      for (const kind of kinds(line, list)) {
        if (!ok.has(`${rel} ${kind} ${lineHash(line)}`)) found.push(`${rel}:${i + 1}: ${kind}`);
      }
    });
  }
  assert.deepEqual(found, [], 'personal details in tracked files:\n' + found.join('\n'));
});

test('no tracked file name holds a personal detail', () => {
  const list = terms();
  const found = tracked().flatMap((rel) => kinds(rel, list).map((k) => `${rel}: ${k}`));
  assert.deepEqual(found, [], 'personal details in tracked file names:\n' + found.join('\n'));
});

test('the rules catch what they are for', () => {
  // Made-up values only; each built from parts so this file holds none of them whole.
  const at = '@';
  assert.deepEqual(kinds('write to sam' + at + 'acme.co', []), ['email']);
  assert.deepEqual(kinds('write to sam' + at + 'acme.example', []), []);
  assert.deepEqual(kinds('phone +1 212 ' + '736 4410', []), ['phone']);
  assert.deepEqual(kinds('phone +1 212 555 0100', []), []);
  assert.deepEqual(kinds('peer ' + '100.101' + '.2.3', []), ['ip']);
  assert.deepEqual(kinds('cwd /' + 'Users/sam/project', []), ['home-path']);
  assert.deepEqual(kinds('cwd /' + 'Users/user/project', []), []);
  assert.deepEqual(kinds('key sk-ant-' + 'api03-Q7vR2mLk9TzW4pXs8NbY1cHd', []), ['secret']);
  assert.deepEqual(kinds('key sk-ant-' + 'FAKEfakeFAKEfake0000', []), []);
  assert.deepEqual(kinds('ssh sam-mini.tail1a2b3c' + '.ts' + '.net', []), ['host']);
  assert.deepEqual(kinds('hello\\nSam Rivera', [/(?<![A-Za-z])Sam Rivera/i]), ['term']);
});

test('every allowlisted line still exists', () => {
  // An entry whose line changed or went away is removed, so the list never covers a new line by accident.
  const present = new Set();
  for (const entry of allowed()) {
    const [rel, kind, digest] = entry.split(' ');
    const path = join(ROOT, rel);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (lineHash(line) === digest && kinds(line, []).includes(kind)) present.add(entry);
    }
  }
  assert.deepEqual([...present].sort(), [...allowed()].sort());
});
