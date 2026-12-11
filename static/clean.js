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

export function stripIds(text) {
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
// They want: ... Read the chat first, then hold the text for my yes."). Aaron sees at most a short name.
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
