// The one place the console decides what text is fit to show. Every message, channel name and
// session title passes through here before it is drawn: no internal id and no internal
// instruction ever reaches the screen, and long text is cut only at the end of a sentence.
// Pure functions; tests/clean.test.mjs runs them under node.

const HEX32 = /\b[0-9a-f]{32}\b/gi;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_HEX = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{24,}\b/gi;
// Telegram chat ids (-100...) and any other bare run of 9+ digits. A phone number keeps its "+".
const LONG_NUM = /(?<![\w+])-?\d{9,}\b/g;
const LABELED = /\(?\b(?:chat|conversation|thread|request|run|task|message|group|user|person|event)[ _]?id\b\s*[:=]?\s*[`'"]?[\w:.@-]+[`'"]?\)?/gi;
const KV_ID = /\b\w*_id\s*=\s*\S+/gi;

// Fenced code and JSON keep their own spacing; only the prose around a fence is tidied.
export function stripIds(text) {
  const raw = String(text ?? '');
  if (!raw.includes('```')) return stripIdsPlain(raw);
  return raw.split(/(```[\s\S]*?(?:```|$))/).map((part, i) => {
    if (i % 2) return part;
    const tidy = stripIdsPlain(part);
    return (/^\s*\n/.test(part) && tidy ? '\n' : '') + tidy + (/\n\s*$/.test(part) && tidy ? '\n' : '');
  }).join('');
}

function stripIdsPlain(text) {
  let t = String(text ?? '');
  // "(chat Name, chat id abc)" -> "(chat Name)"; a bare "chat id abc" goes whole.
  t = t.replace(/,\s*(?:chat|conversation)[ _]?id\b\s*[:=]?\s*[`'"]?[\w:.@-]+[`'"]?/gi, '');
  // A card's header and reply line end at a marker; if the line breaks were flattened away, the markers still show where they were.
  if (!/\n/.test(t)) t = t.replace(/\uE004\s*/g, '\n').replace(/\s*[\uE005\uE009]+\s*(?=\u21A9)/g, '\n');
  t = t.replace(/[\uE000-\uF8FF]/g, '');
  t = t.replace(KV_ID, '').replace(LABELED, '');
  t = t.replace(UUID, '').replace(HEX32, '').replace(LONG_HEX, '').replace(LONG_NUM, '');
  if (!/\n/.test(t)) t = t.replace(/\s+(?=\u21A9\s)/g, '\n');
  return t
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]+([,.;:!?)])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

// A button press hands the run an instruction ("Draft a reply from my Messages to X (chat X, chat id ...).
// They want: ... Read the chat first, then hold the text for my yes."). the owner sees at most a short name.
const INTERNAL = /(?:\bchat id\b|conversation_id|Read the chat first|hold the text for my yes|\bThey want:)/i;
const DRAFT = /^\s*Draft a reply(?: from my [\w ]+?)? to (.+?)(?:\s*\(chat\b|\.\s|\s+They want:|$)/i;

export function isInternalInstruction(text) {
  const t = String(text ?? '');
  return /^\s*Draft a reply\b/i.test(t) || INTERNAL.test(t);
}

export function instructionName(text) {
  const raw = String(text ?? '');
  const m = raw.match(DRAFT);
  if (!m) return /^\s*Draft a reply\b/i.test(raw) ? 'Reply' : '';
  const who = stripIds(m[1]).replace(/[.,;:\s]+$/, '');
  return who ? `Reply to ${who}` : 'Reply';
}

// What to draw for a message body: the text without ids; an internal instruction shows as its short
// name, or not at all.
export function showText(text) {
  const raw = String(text ?? '');
  if (isInternalInstruction(raw)) return instructionName(raw);
  return stripIds(raw);
}

// A title or channel name: one line, no ids, no bracketed routing, an instruction by its short name.
export function showTitle(text) {
  const raw = String(text ?? '');
  const base = isInternalInstruction(raw) ? instructionName(raw) : stripIds(raw);
  return base.replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

// ---- cutting long text at a boundary --------------------------------------------------------------
// head is what shows at rest, rest sits behind an expand control. The cut falls on a paragraph break,
// else the end of a sentence, never inside a word, and the head never carries a trailing "...".
const SENTENCE_END = /[.!?][)"'”’]*(?=\s|$)/g;

function lastBoundary(text, limit) {
  let cut = -1;
  const para = /\n\s*\n/g;
  let m;
  while ((m = para.exec(text)) && m.index <= limit) cut = m.index;
  if (cut > 0) return cut;
  SENTENCE_END.lastIndex = 0;
  while ((m = SENTENCE_END.exec(text)) && m.index + m[0].length <= limit) cut = m.index + m[0].length;
  return cut;
}

export function foldAt(text, max = 900) {
  const t = String(text ?? '');
  if (t.length <= max) return { head: t, rest: '' };
  let cut = lastBoundary(t, max);
  if (cut < max * 0.3) {
    // Nothing near enough before the limit: take the first boundary after it rather than split a word.
    const after = t.slice(max).search(/[.!?][)"'”’]*(?=\s)|\n\s*\n/);
    cut = after < 0 ? -1 : max + after + (t.slice(max)[after] === '\n' ? 0 : 1);
  }
  if (cut <= 0 || cut >= t.length) return { head: t, rest: '' };
  return { head: t.slice(0, cut).trimEnd(), rest: t.slice(cut).replace(/^\s+/, '') };
}

// Text the sender itself clipped ("... this week's is…") loses its clipped tail: it ends at the last whole sentence.
export function dropClippedTail(text) {
  const t = String(text ?? '').trimEnd();
  if (!/(?:\u2026|\.\.\.)$/.test(t)) return t;
  const body = t.replace(/(?:\u2026|\.\.\.)+$/, '').trimEnd();
  const m = /^[\s\S]*[.!?][)"'\u201d\u2019]*(?=\s)/.exec(body);
  return m ? m[0].trimEnd() : body;
}

// The API's short preview (about 240 characters) when the whole text is not at hand: keep what ends at a
// sentence, drop the clipped tail.
export function wholeSentences(preview, clipped) {
  const t = String(preview ?? '').trim();
  if (!clipped) return t;
  const cut = lastBoundary(t, t.length);
  if (cut > 0) return t.slice(0, cut).trimEnd();
  const sp = t.lastIndexOf(' ');
  return (sp > 0 ? t.slice(0, sp) : t).replace(/[,;:\s-]+$/, '').trimEnd();
}

// A flattened list: "Lead. \u2022 one \u2022 two \u2022 three" is a lead and its items. Fewer than two bullets is plain text.
export function splitInlineBullets(line) {
  const parts = String(line ?? '').split(/\s+\u2022\s+/);
  if (parts.length < 3) return null;
  return { lead: parts[0].trim(), items: parts.slice(1).map(p => p.trim()).filter(Boolean) };
}

// ---- no blobs at rest (the owner asked on 2026-12-10 that blobs of text never appear
// in anything shown to him or in the UI) ----------------------------------------------------------------
// A message longer than about three lines or 280 characters shows its lead and structure, folded to
// about four lines, ending on a whole line or sentence; the rest opens from one control.
const LINE_CHARS = 88; // about one rendered line of thread text
export function foldLead(text, { chars = 280, lines = 4 } = {}) {
  const t = String(text ?? '').replace(/\r/g, '').trim();
  const rows = t.split('\n');
  const cost = row => Math.max(1, Math.ceil(row.trim().length / LINE_CHARS));
  const total = rows.reduce((n, r) => n + (r.trim() ? cost(r) : 0), 0);
  if (t.length <= chars && total <= lines) return { head: t, rest: '' };
  const head = [];
  let used = 0; let len = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row.trim()) { if (head.length) head.push(row); continue; }
    const c = cost(row);
    if (head.some(r => r.trim()) && (used + c > lines || len + row.length > chars)) {
      // A lead that is only a short line ("You", "Here's where things stand:") also shows the first
      // sentence of what follows, so the fold never leaves a bare label.
      if (len < 60 && !/^\s*([-*\u2022]|\d+[.)])\s/.test(row)) {
        const cut = sentencesUpTo(row, Math.max(120, chars - len));
        if (cut.rest) {
          const h = [...head, cut.head].join('\n').trimEnd();
          return { head: h, rest: [cut.rest, ...rows.slice(i + 1)].join('\n').trim() };
        }
        head.push(row); used += c; len += row.length;
        continue;
      }
      break;
    }
    if (!head.some(r => r.trim()) && (c > lines || row.length > chars)) {
      // One long first line: its first sentences, never mid-sentence.
      const cut = foldAt(row, chars);
      if (cut.rest) {
        const rest = [cut.rest, ...rows.slice(i + 1)].join('\n').trim();
        return { head: cut.head, rest };
      }
    }
    head.push(row); used += c; len += row.length;
  }
  // It never ends on a line that only opens what follows ("Approved so far:"): that line goes with its list.
  const said = () => head.filter(r => r.trim());
  while (said().length > 1 && /:\s*$/.test(said().at(-1))) { while (!head.at(-1).trim()) head.pop(); head.pop(); }
  const h = head.join('\n').trimEnd();
  const rest = t.slice(h.length).replace(/^\s+/, '');
  return rest ? { head: h, rest } : { head: t, rest: '' };
}

// The sentences of one line that fit a budget (at least the first one), and the rest.
function sentencesUpTo(row, budget) {
  const ends = [...row.matchAll(/[.!?][)"'\u201d\u2019]*(?=\s)/g)].map(m => m.index + m[0].length);
  if (!ends.length) return { head: row, rest: '' };
  const fit = ends.filter(e => e <= budget);
  const cut = fit.length ? fit[fit.length - 1] : ends[0];
  return { head: row.slice(0, cut).trimEnd(), rest: row.slice(cut).trim() };
}

// A run-on sentence that lists many things becomes a lead line and a list when the separators make it
// mechanical: "Lead: a, b, c and d" (three or more after a colon) or five or more short comma items.
export function splitRunOn(line) {
  const text = String(line ?? '').trim();
  if (text.length < 60 || /^-{3}|^\[/.test(text)) return null;
  // A comma inside brackets belongs to its item ("the MCP interface (deploy failing, not live)"): only top-level breaks split.
  const parts = s => {
    const src = s.replace(/[.;]\s*$/, '');
    let depth = 0; let masked = '';
    for (const ch of src) { if ('([{'.includes(ch)) depth += 1; else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1); masked += depth && (ch === ',' || ch === ';') ? '\u0001' : ch; }
    return masked.split(/,\s+(?:and\s+|or\s+)?|;\s+|\s+and\s+(?=[^,]*$)/).map(p => p.replace(/\u0001/g, m => ',').trim()).filter(Boolean);
  };
  const short = items => items.every(p => p.split(/\s+/).length <= 12 && !/[.!?]\s/.test(p));
  const colon = text.match(/^([^:]{3,120}):\s+(.+)$/);
  if (colon) {
    const items = parts(colon[2]);
    if (items.length >= 3 && short(items)) return { lead: `${colon[1]}:`, items };
  }
  const items = parts(text);
  if (items.length >= 5 && short(items)) {
    const m = items[0].match(/^(.{1,80}?\b(?:would|will|can|could|to|is|are|was|were|has|have)\b)\s+(.+)$/i);
    if (m) return { lead: m[1], items: [m[2], ...items.slice(1)] };
    return { lead: '', items };
  }
  return null;
}

// A session's name in a row or chip: no bot mention, no quoted reply header, one line.
export function sessionName(text) {
  return showTitle(String(text ?? '').replace(/^---\s*THE MESSAGE THIS REPLIES TO:[\s\S]*?---\s*/i, '').replace(/(^|\s)@\w+\b/g, ' ')).replace(/^[\s,.:;-]+/, '').trim();
}

// A group message reaches the run with the gateway's routing header and its reply policy for the run
// ("Group WhatsApp response policy: ... return exactly [SILENT]."). Neither is the sender's words, and
// the policy is the bot's own instruction: both go. The header can hold brackets of its own.
export function splitRouting(raw) {
  const text = String(raw ?? '');
  let header = ''; let body = text;
  if (/^\[(?:inkbox:|(?:telegram|whatsapp|imessage)\s+group|\w+ group:|[^\]\n]*(?:conversation_id=|from[:=]))/i.test(text)) {
    let depth = 0; let end = -1;
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === '[') depth += 1;
      else if (text[i] === ']') { depth -= 1; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) return { header: text, body: '' };
    header = text.slice(1, end); body = text.slice(end + 1);
  }
  return { header, body: dropPolicy(body).trim() };
}
export function dropPolicy(text) {
  const lines = String(text ?? '').split('\n');
  const start = lines.findIndex(l => /^\s*\]?\s*Group \w+ response policy:/i.test(l));
  if (start < 0) return String(text ?? '');
  let end = lines.findIndex((l, i) => i >= start && /\[SILENT\]/.test(l));
  if (end < 0) end = start;
  return [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n');
}

// A reply in a chat arrives with the message it answers quoted between two marker lines. The person's
// own words are what follows; the quoted message is shown only as a one-line quote above them.
const QUOTE_START = /^---\s*THE MESSAGE THIS REPLIES TO:\s*([^\n]*?)\s*---\s*\n?/i;
const QUOTE_END = /\n?---\s*END OF THE REPLIED-TO MESSAGE[^\n]*---\s*\n?/i;
export function splitQuote(text) {
  const t = String(text ?? '');
  const m = t.match(QUOTE_START);
  if (!m) return { quote: '', body: t };
  const rest = t.slice(m[0].length);
  const end = rest.search(QUOTE_END);
  if (end < 0) return { quote: '', body: rest.trim() };
  const quoted = stripMedia(rest.slice(0, end)).text.trim();
  const body = rest.slice(end).replace(QUOTE_END, '').trim();
  return { quote: quoted.split('\n').find(l => l.trim()) || '', body };
}
// An attached photo arrives as a bracketed block with its file path and an automatic description;
// on screen it is a photo mark, never the path or the description.
export function stripMedia(text) {
  let photos = 0;
  const refs = [];
  let out = String(text ?? '').replace(/\[photo (ph-[0-9a-f]{12})\]/gi, (_, ref) => { photos += 1; refs.push(ref); return ''; });
  out = out.replace(/\[(?:photo|image|attachments?(?: received)?)[^\]]*?(?:\n[^\]]*)*\]/gi, () => { photos += 1; return ''; });
  // An older answer still lists the stored file ("- /x/whatsapp-1.jpg (image/jpeg)"): never a name or a type.
  out = out.replace(/^[ \t]*[-\u2022]?[ \t]*[^\n]*\((?:image|audio|video|application|text)\/[\w.+-]+\)[ \t]*$/gim, () => { photos += 1; return ''; });
  return { text: out.replace(/\n{3,}/g, '\n\n').trim(), photos, refs };
}

// A name the gateway cut to its first words with no mark (its titles hold about eight): when a fuller text of the same
// record goes on from it, that text's first sentence is the name; else one that plainly stops short (on a joining word,
// inside a bracket or a quote) ends in a visible "…". A name is never left cut without a sign (2026-12-23).
const DANGLES = /\s(?:and|or|but|the|a|an|to|with|of|for|in|on|is|it|as|at|by|from|that|you|your|every|be|able|whose|which|\+|&)$|[,:(+&-]$/i;
export function wholeName(title, ...fuller) {
  const name = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name.endsWith('…') || name.split(' ').length < 4) return name;
  for (const text of fuller) {
    const whole = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!whole.toLowerCase().startsWith(`${name.toLowerCase()} `)) continue;
    const said = whole.match(/^.+?[.!?](?=\s|$)/)?.[0] || whole;
    return said.length <= 140 ? said.replace(/\.$/, '') : `${name}…`;
  }
  const open = name.split('(').length > name.split(')').length || name.split('"').length % 2 === 0;
  return name.split(' ').length > 5 && (open || DANGLES.test(name)) ? `${name.replace(/[\s,:(+&-]+$/, '')}…` : name;
}
// An answer to someone, in a list: who asked and what, without the words every such row opens with
// ("Answer Robin — Hi bot, when does it open" is "Robin: when does it open").
export function askName(text, bot = '') {
  const m = String(text ?? '').match(/^Answer (.{2,40}?) [—–-] (.+)$/s);
  if (!m) return String(text ?? '');
  const name = bot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const said = m[2].replace(new RegExp(`^(?:(?:hi|hey|hello)\\b[\\s,]*)?(?:@?${name || '\\b\\B'}\\b[\\s,:]*)?`, 'i'), '');
  return `${m[1]}: ${said || m[2]}`;
}
// An ask's name whole. The gateway cuts "Answer Robin — ..." to its first words; what led to the ask, opened, holds each
// message whole, so the name is the one it starts. `told`: that message is all there was, so it is not shown twice.
export function askWhole(card = {}) {
  const head = String(card.headline ?? '').replace(/\s+/g, ' ').trim();
  const m = head.match(/^(Answer (.{2,40}?) [—–-] )(.+)$/);
  if (!m) return { name: wholeName(head), told: false };
  const cut = m[3].replace(/…$/, '');
  const said = String(card.trigger_opened || card.trigger_line || '').replace(/^[^\p{L}\p{N}@]+/u, '').replace(/ · [^·\n]*$/, '').split(/\n\s*\n/).map(t => t.replace(/\s+/g, ' ').trim());
  if (said[0].toLowerCase().startsWith(`${m[2].toLowerCase()}: `)) said[0] = said[0].slice(m[2].length + 2);
  const whole = said.find(t => t.toLowerCase().startsWith(cut.toLowerCase()));
  if (!whole) return { name: wholeName(head), told: false };
  if (whole.length <= 160) return { name: `${m[1]}${whole}`, told: said.length === 1 };
  const first = whole.match(/^.+?[.!?](?=\s|$)/)?.[0] || '';
  return { name: `${m[1]}${first && first.length <= 160 ? first : `${cut}…`}`, told: false };
}
// Whether a name may still be cut: it holds as many words as the gateway keeps. What it is about is then shown with it.
export const mayBeCut = name => /…$/.test(name) || String(name ?? '').trim().split(/\s+/).length === 8;
