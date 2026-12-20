// The real logo of the product a connection is (its mail and calendar provider, its code host, its cloud), chosen by
// the words in the connection's name. The files are in static/logos/, served from this repo; nothing is fetched from
// any other host. A connection that is none of these products has no logo, never a made-up one.
// The brand logos belong to their owners; the single-colour ones are from Simple Icons (CC0), the rest are the
// products' own marks.
export const LOGO_VERSION = 'tools1';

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
  [/granola/, 'granola.png'],
];

export function logoFor(name) {
  const text = String(name || '').toLowerCase().replace(/[_]+/g, '-');
  const hit = LOGO_RULES.find(([re]) => re.test(text));
  return hit ? `/static/logos/${hit[1]}?v=${LOGO_VERSION}` : '';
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
