// Which generic line icon a source or connection gets, chosen by what it is (never a brand logo).
// The built-in rules are below. A machine can add its own rules in a private file that serve.py hands out
// at /local/icon-rules.json (a list of [pattern, icon] pairs); those are tried before the built-in ones.
// A missing, empty or bad file leaves the built-in rules as they are.
export const BUILTIN_RULES = [
  [/mail|gmail|inbox/, 'mail'], [/calendar/, 'calendar'], [/coursework|brightspace|d2l|school/, 'school'],
  [/chat|telegram|slack|instagram|linkedin|phone|sms|imessage|voice|whatsapp/, 'chat'], [/auth0|auth\b/, 'permissions'], [/granola|notes/, 'notes'],
  [/brain|memory/, 'memory'], [/analytics|quickbooks|stripe|5500|pension|dol\b|chart|runpod/, 'chart'],
  [/code|github|linear|sentry|hugging|context7|vercel|coolify|aws|amazon|cloudflare/, 'code'],
  [/google|drive|dropbox|docs|notion|airtable|file/, 'files'], [/apollo|crm|operators|people/, 'people'],
  [/web|playwright|brave|search|website|uscis|legal|[-_]admin\b/, 'web'],
];

let extraRules = [];

// Turn what the file held into usable rules; anything that is not a [pattern, icon] pair of text is skipped.
export function parseExtraRules(data) {
  if (!Array.isArray(data)) return [];
  const out = [];
  for (const pair of data) {
    if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') continue;
    if (!/^[a-z0-9-]+$/.test(pair[1])) continue;
    try { out.push([new RegExp(pair[0], 'i'), pair[1]]); } catch { /* a bad pattern is skipped */ }
  }
  return out;
}

export function setExtraRules(data) { extraRules = parseExtraRules(data); }

export function kindIcon(...parts) {
  const text = parts.filter(Boolean).join(' ').toLowerCase();
  const hit = extraRules.find(([re]) => re.test(text)) || BUILTIN_RULES.find(([re]) => re.test(text));
  return hit ? hit[1] : 'plug';
}

// Fetched once at start. Any failure (no route, no file, not JSON) leaves the built-in rules alone.
export async function loadExtraRules(fetchFn = globalThis.fetch, url = '/local/icon-rules.json') {
  try {
    const res = await fetchFn(url, { cache: 'no-cache' });
    if (!res || !res.ok) return;
    setExtraRules(await res.json());
  } catch { /* the built-in rules stay */ }
}
