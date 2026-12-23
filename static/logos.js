// The real logo of the product a connection is (its mail and calendar provider, its code host, its cloud), chosen by
// the words in the connection's name. The files are in static/logos/, served from this repo; nothing is fetched from
// any other host. A connection that is none of these products has no logo, never a made-up one.
// The brand logos belong to their owners; the single-colour ones are from Simple Icons (CC0), the rest are the
// products' own marks (each one's source is in THIRD_PARTY_NOTICES.md).
//
// A deployment can add marks of its own without changing this repository: logo files in a private folder on the
// machine and a map from a connection's name to one of them, handed out by serve.py at /local/logos.json and
// /local/logos/<file> (README, "Private logos"). A name in that map wins over everything here; a prefix in it
// (a key ending in *) is tried only after the products here, so a product the connection is keeps its own logo.
export const LOGO_VERSION = 'pass1';

// [pattern on the connection's name, logo file]; the first that matches wins, so a narrower product comes first.
export const LOGO_RULES = [
  [/outlook/, 'outlook.svg'], [/\bteams\b|ms-?teams/, 'teams.svg'], [/sharepoint/, 'sharepoint.svg'], [/onedrive/, 'onedrive.svg'],
  [/gmail/, 'gmail.svg'], [/g(oogle)?[-_ ]?cal(endar)?\b|\bcalendar\b/, 'google_calendar.svg'],
  [/\bdrive\b|g(oogle)?[-_ ]?docs|\bsheets\b/, 'google_drive.svg'], [/analytics/, 'googleanalytics.svg'],
  [/google|\bgws\b|workspace/, 'google.svg'],
  [/github|\bgh\b/, 'github.svg'], [/slack/, 'slack.svg'], [/notion/, 'notion.svg'], [/zoom/, 'zoom.svg'],
  [/zapier/, 'zapier.svg'], [/salesforce/, 'salesforce.svg'], [/linkedin/, 'linkedin.svg'], [/instagram/, 'instagram.svg'],
  [/dropbox/, 'dropbox.svg'], [/\bbox\b/, 'box.svg'], [/\baws\b|amazon/, 'aws.svg'], [/cloudflare/, 'cloudflare.svg'],
  [/vercel/, 'vercel.svg'], [/stripe/, 'stripe.svg'], [/quickbooks|\bqbo\b/, 'quickbooks.svg'], [/\blinear\b/, 'linear.svg'],
  [/telegram/, 'telegram.svg'], [/twilio/, 'twilio.svg'], [/auth0/, 'auth0.svg'], [/supabase/, 'supabase.svg'],
  [/claude|anthropic/, 'claude.svg'], [/hubspot/, 'hubspot.svg'], [/figma/, 'figma.svg'], [/sentry/, 'sentry.svg'],
  [/docker/, 'docker.svg'], [/imessage/, 'imessage.svg'], [/whatsapp/, 'whatsapp.svg'], [/discord/, 'discord.svg'],
  [/jira/, 'jira.svg'], [/trello/, 'trello.svg'], [/asana/, 'asana.svg'], [/airtable/, 'airtable.svg'],
  [/shopify/, 'shopify.svg'], [/mailchimp/, 'mailchimp.svg'], [/openai/, 'openai.svg'], [/hugging/, 'huggingface.svg'],
  [/granola/, 'granola.png'], [/\bapollo\b/, 'apollo.svg'], [/coolify/, 'coolify.svg'], [/brightspace|\bd2l\b/, 'd2l.svg'],
  [/runpod/, 'runpod.svg'], [/pinecone/, 'pinecone.svg'], [/greptile/, 'greptile.svg'], [/playwright/, 'playwright.svg'],
  [/\bdelta\b/, 'delta.png'], [/givesmart/, 'givesmart.svg'], [/\bmonday\b/, 'monday.png'],
  [/\bengage\b|encoura/, 'encoura.png'], [/\btreg\b/, 'treg.svg'],
];

// A connection named after one Google product that also reads and sends mail is the whole Google Workspace, so it
// carries Google's own mark rather than that one product's.
const WORKSPACE = /\bdrive\b|\bdocs\b|\bsheets\b/;

let privateExact = new Map();
let privatePrefix = [];

// Turn what /local/logos.json held into the map: {"name": "file.png"} for one connection, {"prefix*": "file.svg"}
// for every connection whose name starts so. Anything that is not a name and a plain file name is skipped.
export function setPrivateLogos(data) {
  privateExact = new Map();
  privatePrefix = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  for (const [key, file] of Object.entries(data)) {
    if (typeof file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.(svg|png|jpe?g|webp)$/.test(file)) continue;
    const k = String(key).trim().toLowerCase();
    if (!k || k === '*') continue;
    if (k.endsWith('*')) privatePrefix.push([k.slice(0, -1), file]);
    else privateExact.set(k, file);
  }
  privatePrefix.sort((a, b) => b[0].length - a[0].length);
}

// Fetched once per visit. Any failure (no route, no file, not JSON) leaves only the logos in this repository.
export async function loadPrivateLogos(fetchFn = globalThis.fetch, url = '/local/logos.json') {
  try {
    const res = await fetchFn(url, { cache: 'no-cache' });
    if (!res || !res.ok) return;
    setPrivateLogos(await res.json());
  } catch { /* the repository's logos stay */ }
}

const privateUrl = file => `/local/logos/${encodeURIComponent(file)}`;

// The logo for a connection by its name; `tools` (the names of its tools, optional) tells a whole Google Workspace
// from one Google product.
export function logoFor(name, tools = []) {
  const raw = String(name || '').trim().toLowerCase();
  if (privateExact.has(raw)) return privateUrl(privateExact.get(raw));
  const text = raw.replace(/[_]+/g, '-');
  if (WORKSPACE.test(text) && tools.some(t => /gmail/i.test(String(t)))) return `/static/logos/google.svg?v=${LOGO_VERSION}`;
  const hit = LOGO_RULES.find(([re]) => re.test(text));
  if (hit) return `/static/logos/${hit[1]}?v=${LOGO_VERSION}`;
  const pre = privatePrefix.find(([p]) => raw.startsWith(p));
  return pre ? privateUrl(pre[1]) : '';
}

// A product's name as the product writes it, for the words of a connection's name.
const PROPER = {
  github: 'GitHub', aws: 'AWS', imessage: 'iMessage', onedrive: 'OneDrive', sharepoint: 'SharePoint', hubspot: 'HubSpot',
  quickbooks: 'QuickBooks', linkedin: 'LinkedIn', huggingface: 'Hugging Face', whatsapp: 'WhatsApp', openai: 'OpenAI',
  youtube: 'YouTube', gmail: 'Gmail', mcp: 'MCP', api: 'API', crm: 'CRM', sms: 'SMS', pdf: 'PDF', dns: 'DNS', ai: 'AI',
  gcal: 'Google Calendar', qbo: 'QuickBooks', auth0: 'Auth0',
};

export function properWords(text) {
  return String(text || '').replace(/[_-]+/g, ' ').trim().split(/\s+/).filter(Boolean)
    .map(w => PROPER[w.toLowerCase()] || (w[0].toUpperCase() + w.slice(1))).join(' ');
}

// The mark of a watched source (its connection's name, its group, its logo's domain, from the gateway): the product's own
// file here, else the gateway's copy of the logo of that domain, else nothing.
const GROUP_PRODUCT = { mail: 'gmail', calendar: 'google calendar', school: 'd2l' };
export function sourceLogo(src, apiBase = '') {
  const conn = String(src?.connection || '');
  const domain = String(src?.logo || '').toLowerCase();
  const known = domain && !/^google\.com$/.test(domain) ? logoFor(domain) : '';
  if (known) return known;
  const group = String(src?.group || '').toLowerCase();
  const byGroup = /outlook|office|exchange/i.test(conn) ? 'outlook' : GROUP_PRODUCT[group];
  const local = (byGroup && (!domain || /google|gmail|microsoft|outlook|d2l/.test(domain) || group !== 'mail') && logoFor(byGroup)) || '';
  if (local) return local;
  if (/^[a-z0-9][a-z0-9.-]{1,78}\.[a-z]{2,}$/.test(domain) && apiBase) return `${apiBase}/connections/logo/${domain}`;
  return (byGroup && logoFor(byGroup)) || (conn && logoFor(conn)) || '';
}
