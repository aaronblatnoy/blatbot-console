// An approval, drawn from the card the gateway serves for it (askcard.card_view), the same card he gets on Telegram:
// the headline, the action's own words part by part, the trigger line, the conversation behind More, the question and
// its answers, the buttons with what each does. The same order, the same words, the same buttons; no words are added or
// reworded here, and none are cut. A draft reads as a letter in a panel of its own (who it goes to, its subject, its
// words); a call reads as named fields; a proof is its pictures at the size the page allows.
// html()/proofHtml() draw the open item of the decision view (decide.js); html(request, { compact: true }) draws the same
// ask as a card inside something else (a goal), or bare inside its opened row (the Overview). Loaded by console.js, which hands over its helpers.
import { factsHTML } from './rows.js?v=pass9';
import { wholeName, mayBeCut, askWhole } from './clean.js?v=pass9';

export const KIND_ICON = { email: 'mail', message: 'chat', calendar: 'calendar', web: 'web', code: 'code',
  access: 'permissions', question: 'bubble', other: 'approvals' };
const KIND_WORD = { email: 'Email', message: 'Message', calendar: 'Calendar', web: 'Web step', code: 'Code', access: 'Access', question: 'Question' };

// The trigger line's own mark, drawn as the console's line icon for it (a reply, a coding run, the
// calendar, a goal, a schedule); any other mark is shown as the card has it.
const MARK_ICON = { '\u21a9': 'undo', '\ud83d\udd27': 'code', '\ud83d\udcc5': 'calendar', '\ud83c\udfaf': 'goal', '\u23f0': 'timers' };

// The card's words, read as what they are. A part whose lines are "Name: value" (under a first line that names it, or
// not) is a set of fields; "Message:" starts the words of the letter they belong to, and what follows is that letter
// until the next named set; another name alone over several lines ("Brief:", "Answers:") is a field that long; a line
// "I would ..." on its own names the set under it; "Note:" lines are notes; anything else is a paragraph. Every word
// stays, in the card's order.
// An original from a chat (Telegram, a text, ...) is its heading then one line per message, "who, time: words"; each is a
// row. A line that is no new message goes on the one before it, until a named set, a note or a card heading.
const FIELD = /^([A-Z][A-Za-z ]{0,18}):(?:\s+(.*))?$/;
const PHRASE = /^I would [a-z ]{2,24}$/;
const TALK_HEAD = /^Original (?:message|text)$/;
const TALK = /^([^:\n]{1,160}?)(?:, ((?:[A-Z][a-z]{2} \d{1,2}\/\d{1,2} )?\d{1,2}:\d{2} [AP]M))?: (\S.*)$/;
const NOT_A_NAME = /^(?:From|To|Cc|Bcc|Date|Subject|In|On|Message|File|Note|Could not be shown)$/;
const AFTER_TALK = /^(?:I would\b|What I (?:did|would do)\b|Done\b|Will do\b|Draft reply$|Reply sent$|Draft saved$|Result$|Original |Message:|Note:|Could not be shown:)/;
const messageOf = line => { const m = String(line).match(TALK); return m && !NOT_A_NAME.test(m[1]) ? { who: m[1], when: m[2] || '', words: m[3] } : null; };
// The lines of a chat original, onto its rows.
function hear(talk, lines, gap) {
  for (const [at, line] of lines.entries()) {
    const said = messageOf(line);
    const last = talk[talk.length - 1];
    // Among timed messages only a timed line starts one: "Boots: yes" is more of what was being said.
    if (said && (!last || said.when || (!last.when && said.who === last.who))) talk.push(said);
    else if (last) last.words += `${at ? '\n' : gap}${line}`;
  }
}
export function blocksOf(parts) {
  const out = [];
  let panel = null;       // the set of fields being filled
  let words = null;       // where the paragraphs that follow belong: the letter's words, or one long field
  const start = (title, fields = []) => { panel = { type: 'panel', title, fields, body: [] }; words = null; out.push(panel); };
  const rest = (parts || []).map(String);
  let talk = null;        // the rows of the chat original being read
  for (const [at, part] of rest.entries()) {
    const lines = part.split('\n');
    if (TALK_HEAD.test(lines[0]) && messageOf(lines[1] || '')) {
      start(lines[0]);
      talk = panel.talk = [];
      hear(talk, lines.slice(1), '');
      panel = null;
      continue;
    }
    if (talk && !AFTER_TALK.test(lines[0])) { hear(talk, lines, '\n\n'); continue; }
    talk = null;
    const pairs = lines.map(line => line.match(FIELD));
    const titled = !pairs[0] && lines.length > 1 && pairs.slice(1).every(Boolean);
    const allPairs = pairs.every(Boolean);
    if (/^Message:/.test(lines[0])) {
      const said = part.replace(/^Message:\s*/, '');
      if (!panel) start('');
      const letter = panel;
      if (said) letter.body.push(said);
      words = lines.length > 1 ? more => letter.body.push(more) : null;      // on its name's own line it is whole
      continue;
    }
    if (lines.every(line => /^(?:Note:|Could not be shown:)/.test(line))) { out.push({ type: 'notes', lines }); panel = null; words = null; continue; }
    if (PHRASE.test(part)) { start(part); continue; }
    if (titled) { start(lines[0], pairs.slice(1).map(m => [m[1], m[2] || ''])); continue; }
    if (allPairs && !words) {
      const fields = pairs.map(m => [m[1], m[2] || '']);
      if (panel) panel.fields.push(...fields); else start('', fields);
      continue;
    }
    // Fields, the last of them a name alone on its line with its value on the lines under it.
    const alone = words ? -1 : pairs.findIndex(m => m && !m[2]);
    if (panel && alone >= 0 && alone < lines.length - 1 && pairs.slice(0, alone).every(Boolean)) {
      // What merging does stands on the last line of a merge's summary, under its own name.
      const last = lines.length > alone + 2 && /^Merging it: /.test(lines[lines.length - 1]) ? pairs[lines.length - 1] : null;
      const field = [pairs[alone][1], lines.slice(alone + 1, last ? -1 : undefined).join('\n')];
      panel.fields.push(...pairs.slice(0, alone).map(m => [m[1], m[2]]), field, ...(last ? [[last[1], last[2]]] : []));
      if (last) continue;
      words = more => { field[1] += `\n\n${more}`; };
      continue;
    }
    // The files that go with a letter stand after its words, each under its own name: they are its fields, not its words.
    if (panel?.body.length && lines.every(line => /^File: \S/.test(line)) && !rest.slice(at + 1).some(more => !/^(?:File|Note|Could not be shown): /.test(more))) { panel.fields.push(...pairs.map(m => [m[1], m[2]])); continue; }
    if (words) words(part);
    else { out.push({ type: 'words', text: part }); panel = null; }
  }
  return out;
}

// A held write's card is laid out as a suggested task's is (the owner, 2026-12-24: "for the approvals use the same format as
// for suggested"): its headline opens with fixed words that this page already says, so its name is the action after them.
export const APPROVAL = 'Approval needed: ';
export const isTask = card => /^(?:Approval needed|Suggested task): \S/.test(String(card?.headline || ''));
export const taskName = name => String(name || '').replace(/^Approval needed:\s*/, '');
// What set it off, from the card's own source line ("↩ Dana Lee · email · 5:21 PM"), as the few facts a suggestion shows.
export function factsOf(line) {
  const parts = String(line || '').replace(/^[^\p{L}\p{N}]+/u, '').split(' · ').map(p => p.trim()).filter(Boolean);
  const when = parts.length > 1 && /\d:\d\d/.test(parts[parts.length - 1]) ? parts.pop() : '';
  if (/^(?:Goal|Schedule|Coding run)$/.test(parts[0] || '')) return [['From', parts.join(': ')], ['When', when]].filter(([, v]) => v);
  return [['Who', parts[0] || ''], ['From', parts.slice(1).join(' · ')], ['When', when]].filter(([, v]) => v);
}
// The one line that led to it: the sentence that says what a short message was about, else that message when it is one
// short line (a longer one is under its own name, Original).
export function ledTo(card) {
  const t = card?.trigger || {};
  const words = String(t.words || '').trim();
  return t.context || (words && words.length <= 160 && !words.includes('\n') ? words : '');
}

export function initApprovalCards(ctx) {
  const { escapeHTML: esc, icon, avatar, apiBase, scopeChips, formatTime = () => '', surfaceWord = v => v } = ctx;
  const text = value => esc(String(value ?? ''));
  // An address in the words opens as a link; nothing else about them changes.
  const linked = value => text(value).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, url => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`);
  const lines = value => `<span class="acard-text">${linked(value)}</span>`;
  let seq = 0;
  // The bot's own picture on its lines; a bot with none shows its mark instead. A proof's picture the gateway no longer
  // has is left out, with its thumbnail, rather than drawn as a broken frame.
  document.addEventListener('error', event => {
    const media = event.target;
    if (media instanceof HTMLImageElement && media.matches('.acard-msg-mark')) {
      media.replaceWith(Object.assign(document.createElement('span'), { className: 'acard-msg-mark is-mark', innerHTML: icon('system') }));
      return;
    }
    media.closest?.('.shot-thumb')?.classList.add('is-gone');
    const shot = media.closest?.('.shot');
    if (!shot || shot.classList.contains('is-gone')) return;
    shot.classList.add('is-gone');
    // Another of its pictures takes the place; with none left, its own words are what there is to judge by.
    const card = shot.closest('.acard');
    const other = [...card.querySelectorAll('.shot-thumb:not(.is-gone)')].find(b => b.dataset.proofShot !== shot.dataset.shot);
    if (other) { card.querySelector(`.shot-thumb[data-proof-shot="${shot.dataset.shot}"]`)?.classList.add('is-gone'); other.click(); return; }
    // It says so, and its words stand whole at once (no ease: its height is not known until it is laid out).
    card.querySelector('.facts')?.insertAdjacentHTML('beforeend', `<span class="st" data-tone="bad">${media.matches('video') ? 'Film missing' : 'Picture missing'}</span>`);
    const fold = card.querySelector('.acard-fold[data-open="false"]');
    if (fold) { fold.style.transition = 'none'; toggleFold(card.querySelector('[data-card-more]')); fold.offsetHeight; fold.style.transition = ''; }
  }, true);
  // A picture takes its own shape as soon as it is known, never more than twice its own size.
  const arrived = event => {
    const media = event.target;
    const shot = media.closest?.('.shot');
    if (!shot) return;
    const w = media.naturalWidth || media.videoWidth, h = media.naturalHeight || media.videoHeight;
    if (w && h) { shot.style.setProperty('--ar', (w / h).toFixed(4)); shot.style.setProperty('--most', `${w * 2}px`); }
    shot.classList.remove('is-coming');
  };
  document.addEventListener('load', arrived, true);
  document.addEventListener('loadedmetadata', arrived, true);

  // The trigger line as the card has it ("↩ Dana Lee: ... · 5:04 PM"): its mark in a small tile, its words.
  function triggerLine(line) {
    const value = String(line || '');
    if (!value.trim()) return '';
    const m = value.match(/^(\S{1,3})\s+([\s\S]*)$/);
    const mark = m && !/[\p{L}\p{N}]/u.test(m[1]) ? m[1] : '';
    const rest = mark ? m[2] : value;
    return `<p class="acard-trigger">${mark ? `<span class="acard-trig-mark" aria-hidden="true">${MARK_ICON[mark] ? icon(MARK_ICON[mark]) : text(mark)}</span>` : ''}${lines(rest)}</p>`;
  }

  // A panel: a letter, or a call. Its name and its fields, then its words.
  const CODE = /^(?:Command|Cwd|Path|Url|Query|Code)$/i;
  const talkHTML = talk => `<ol class="letter-talk">${talk.map(m => `<li><b class="talk-who">${text(m.who)}</b><time class="talk-when">${text(m.when)}</time><p class="talk-words">${linked(m.words)}</p></li>`).join('')}</ol>`;
  function panelHTML({ title = '', fields = [], body = [], talk = [] }) {
    const rows = fields.filter(([, value]) => value);
    // What it answers (the original email) is there under its name, shut; what it would do is open.
    const shut = /^Original\b/.test(title);
    return `<${shut ? 'details' : 'div'} class="letter">${title ? (shut ? `<summary class="letter-name">${text(title)}${icon('chev')}</summary>` : `<div class="letter-name">${text(title)}</div>`) : ''}
      ${rows.length ? `<dl class="letter-to">${rows.map(([name, value]) => `<dt>${text(name)}</dt><dd${name === 'Subject' ? ' class="is-subject"' : CODE.test(name) ? ' class="is-code"' : ''}>${linked(value)}</dd>`).join('')}</dl>` : ''}
      ${body.length ? `<div class="letter-words">${body.map(words => `<p>${linked(words)}</p>`).join('')}</div>` : ''}${talk.length ? talkHTML(talk) : ''}</${shut ? 'details' : 'div'}>`;
  }
  const blockHTML = b => (b.type === 'panel' ? panelHTML(b) : b.type === 'notes' ? `<div class="op-block is-quiet">${text(b.lines.join('\n'))}</div>` : `<p class="acard-part">${lines(b.text)}</p>`);

  // The action's words in the card's own order: an email's parts as a letter, a message as a message, the rest as they are.
  function words(card) {
    // A task's words are already named sets of fields: the original, then the work under what it would do.
    if (isTask(card)) return blocksOf(card.words || []).map(blockHTML).join('');
    const email = card.email;
    const message = card.message;
    const parts = card.words || [];
    if (email) {
      const people = list => (list || []).map(p => p.name && p.address && p.name !== p.address ? `${p.name} <${p.address}>` : p.name || p.address).filter(Boolean).join(', ');
      // The one it goes to keeps the name the card knows them by.
      const to = (email.to || []).length === 1 && email.to_name ? [{ ...email.to[0], name: email.to_name }] : email.to;
      const letter = panelHTML({ fields: [['To', people(to) || email.to_name || email.recipients || ''], ['Cc', people(email.cc)], ['Bcc', people(email.bcc)], ['Subject', email.subject || '']], body: email.body ? [email.body] : [] });
      const ofLetter = part => part === email.body || (email.subject && String(part).startsWith(email.subject));
      const first = parts.findIndex(ofLetter);
      if (first < 0) return blocksOf(parts).map(blockHTML).join('') + letter;
      return blocksOf(parts.slice(0, first)).map(blockHTML).join('') + letter + blocksOf(parts.slice(first).filter(part => !ofLetter(part))).map(blockHTML).join('');
    }
    if (message) {
      // The parts around its own words are read together, so "Message:" stays in the panel that names who it goes to.
      const out = [];
      let run = [];
      const read = () => { out.push(...blocksOf(run).map(blockHTML)); run = []; };
      for (const part of parts) {
        if (part !== message.words) { run.push(part); continue; }
        read();
        out.push(`<div class="letter"><div class="letter-words"><p>${text(part)}</p></div></div>`);
      }
      read();
      return out.join('');
    }
    return blocksOf(parts).map(blockHTML).join('');
  }

  function thread(card) {
    const talk = card.conversation || [];
    if (!talk.length) return '';
    return `<ol class="acard-thread">${talk.map(m => `<li class="acard-msg${m.bot ? ' is-bot' : ''}${m.started ? ' is-start' : ''}">
        ${m.bot ? `<img class="acard-msg-mark" src="${esc(apiBase())}/avatar" alt="" aria-hidden="true">` : avatar(m.who, 'sm')}
        <div class="acard-msg-body"><div class="acard-msg-head"><b>${text(m.who)}</b>${m.when ? `<time>${text(m.when)}</time>` : ''}</div>
        <div class="acard-msg-words">${m.started ? `<span class="acard-trig-mark" aria-hidden="true">${icon('undo')}</span>` : ''}${lines(m.words)}</div></div>
      </li>`).join('')}</ol>`;
  }

  // What More opens, in the card's order: the conversation that led to it, then what the opened card
  // holds that the card at rest does not (a whole brief, someone's whole words), then the run's machinery last.
  function fold(card, request) {
    const shown = new Set(card.words || []);
    // The conversation is drawn as a thread, so the card's own lines of it are not said again.
    const talk = (card.conversation || []).length > 0;
    const extra = (card.words_opened || []).filter(part => !shown.has(part) && !(talk && isTask(card) && /^Conversation:/.test(part)));
    const parts = [];
    if ((card.conversation || []).length) parts.push(thread(card));
    else if (card.trigger_opened && card.trigger_opened !== card.trigger_line) parts.push(triggerLine(card.trigger_opened));
    if (extra.length) parts.push(blocksOf(extra).map(blockHTML).join(''));
    for (const piece of card.more_follow || []) parts.push(`<p class="acard-part">${lines(piece)}</p>`);
    const scopes = (request.scopes || []).length ? `<div class="acard-machinery">${scopeChips(request.scopes)}</div>` : '';
    if (scopes) parts.push(scopes);
    return parts.join('');
  }

  // One filled button, named for what it does; every other answer is a quiet word beside it.
  function buttons(card, foldId) {
    const out = [];
    let primary = false;
    for (const b of card.buttons || []) {
      if (b.does === 'more') continue;            // More is drawn last, as on Telegram
      if (b.does === 'yes') { out.push(`<button class="button ${primary ? 'button-secondary' : 'button-primary'}" type="button" data-decision="yes">${text(b.label)}</button>`); primary = true; }
      else if (b.does === 'skip') out.push(`<button class="button button-quiet" type="button" data-decision="no">${text(b.label)}</button>`);
      else if (b.does === 'edit') out.push(`<button class="button button-quiet" type="button" data-show-edit aria-expanded="false">${text(b.label)}</button>`);
      else if (b.does === 'draft') out.push(`<button class="button button-secondary" type="button" data-card-choice="draft">${text(b.label)}</button>`);
      else if (b.does === 'always') out.push(`<button class="button button-quiet" type="button" data-card-choice="always">${text(b.label)}</button>`);
      // An answer reads as its whole words here (Telegram's button holds a few); a tap sends that answer.
      else if (b.does === 'answer') out.push(`<button class="button button-secondary acard-answer" type="button" data-card-answer="${Number(b.answer)}">${text((card.answers || [])[b.answer] || b.label)}</button>`);
    }
    // A question also takes his own words: the box opens in place, as Edit does.
    if (card.takes_words && !out.some(b => b.includes('data-show-edit'))) out.push(`<button class="button button-quiet" type="button" data-show-edit data-edit-answers aria-expanded="false">Answer</button>`);
    if (foldId) out.push(moreHTML(foldId));
    return out.join('');
  }
  const moreHTML = foldId => `<button class="button button-quiet acard-more" type="button" data-card-more aria-expanded="false" aria-controls="${foldId}"><span>More</span></button>`;
  const foldHTML = (foldId, body) => (foldId ? `<div class="acard-fold" id="${foldId}" data-open="false"><div class="acard-fold-inner">${body}</div></div>` : '');

  // The card of an ask the gateway served without one (an older gateway): the same parts, from its record.
  function cardOf(request) {
    if (request.card) return request.card;
    const said = String(request.original_message || '').trim();
    const ask = String(request.outcome?.ask?.question || '').replace(/^Asked you:\s*/, '');
    const headline = String(request.title || request.summary || said || 'Ask').trim();
    return { kind: 'other', headline, words: [], question: ask, answers: [], trigger_line: '', takes_words: false,
      conversation: said && said !== headline ? [{ who: request.sender_name || request.sender || 'Someone', when: formatTime(request.created_at), words: said }] : [],
      buttons: [{ label: 'Approve', does: 'yes' }, { label: 'Decline', does: 'skip' }, { label: 'Edit', does: 'edit' }] };
  }

  // Who it concerns, where it came from and when: the small table a suggestion's facts stand in.
  function taskFacts(card) {
    const facts = factsOf(card.trigger_line);
    return facts.length ? `<dl class="ask-facts">${facts.map(([name, value]) => `<dt>${text(name)}</dt><dd>${text(value)}</dd>`).join('')}</dl>` : '';
  }

  function html(request, { compact = false, bare = false } = {}) {
    const card = cardOf(request);
    const id = esc(request.id);
    const uid = `${id}-${++seq}`;          // the same ask can be drawn on two pages at once
    const foldBody = fold(card, request);
    const foldId = foldBody ? `acard-fold-${uid}` : '';
    const question = card.question && !(card.words || []).some(part => part.includes(card.question)) && !String(card.headline || '').includes(card.question)
      ? `<p class="acard-question">${lines(card.question)}</p>` : '';
    // His order: what it would do (its name), the one line that led to it, then the original and the work.
    const { name, told } = askWhole(card);
    const task = isTask(card);
    const led = task ? ledTo(card) : '';
    const body = `${told || (task && !compact) ? '' : triggerLine(card.trigger_line)}${words(card)}${question}`;
    const note = `<div class="decision-note acard-edit" hidden>
        <textarea aria-label="${card.takes_words ? 'Your answer' : 'Your change'}" rows="3"></textarea>
        <button class="button button-primary" type="button" data-decision="edit">${card.takes_words ? 'Answer' : 'Change'}</button>
      </div>`;
    const open = `class="acard${compact ? ` is-card${bare ? ' is-bare' : ''}` : ''} kind-${esc(card.kind)}" data-request-id="${id}"${bare ? ` aria-label="${text(card.headline)}"` : ` aria-labelledby="acard-head-${uid}"`}`;
    if (compact) return `<article ${open}>
      ${bare ? '' : `<header class="title-bar"><span class="tb-icon" aria-hidden="true">${icon(KIND_ICON[card.kind] || 'approvals')}</span><h3 class="acard-head" id="acard-head-${uid}">${text(card.headline)}</h3></header>`}
      ${body ? `<div class="acard-body">${body}</div>` : ''}${foldHTML(foldId, foldBody)}${note}
      <footer class="acard-actions">${buttons(card, foldId)}</footer>
    </article>`;
    return `<article ${open}>
      <div class="decide-scroll">
        <h2 class="decide-name" id="acard-head-${uid}">${text(task ? taskName(name) : name)}</h2>
        ${task ? `${led ? triggerLine(`↩ ${led}`) : ''}${taskFacts(card)}` : factsHTML([KIND_WORD[card.kind], card.source === 'built' ? '' : surfaceWord(card.source || request.surface), formatTime(request.created_at)])}
        ${body ? `<div class="acard-body">${body}</div>` : ''}${foldHTML(foldId, foldBody)}
      </div>
      <footer class="decide-bar">${note}<div class="acard-actions">${buttons(card, foldId)}</div></footer>
    </article>`;
  }

  // A card answered (here or on Telegram) folds away before its list is drawn again (the Overview's cards).
  function foldAway(element) {
    if (!element || element.classList.contains('is-leaving')) return Promise.resolve();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.style.height = `${element.offsetHeight}px`;
    element.classList.add('is-leaving');
    return new Promise(resolve => {
      requestAnimationFrame(() => { element.style.height = '0px'; });
      setTimeout(resolve, reduce ? 0 : 320);
    });
  }

  // More / Hide: one smooth motion both ways (the owner, 2026-12-21: "more/hide should be a nice animation"). The
  // fold's height eases from what it is now to what it will be (the words' own height, or nothing), the words fade
  // over the same time (decide.css), and at the end an open fold goes back to its own height, so nothing
  // below moves at the start or the end. A press in the middle turns it around from where it is.
  function toggleFold(button) {
    const fold = button.closest('.acard')?.querySelector('.acard-fold');
    if (!fold) return;
    const inner = fold.firstElementChild;
    const open = fold.dataset.open !== 'true';
    const from = fold.getBoundingClientRect().height;
    fold.dataset.open = String(open);
    button.setAttribute('aria-expanded', String(open));
    const word = button.querySelector('span') || button;
    word.textContent = open ? 'Hide' : 'More';
    clearTimeout(fold._settle);
    const still = fold.style.transition === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !inner) { fold.style.height = ''; return; }
    const to = open ? inner.offsetHeight : 0;
    fold.style.height = `${from}px`;
    fold.offsetHeight;                              // the start, drawn, so the change runs from it
    fold.style.height = `${to}px`;
    // Opened under the bar at the foot, its first words come into view as it opens.
    const pane = fold.closest('.decide-scroll');
    if (open && pane) {
      const past = fold.getBoundingClientRect().top + Math.min(to, pane.clientHeight * .7) - pane.getBoundingClientRect().bottom;
      if (past > 0) pane.scrollBy({ top: past, behavior: 'smooth' });
    }
    const settle = () => { if (fold.dataset.open === String(open)) fold.style.height = ''; };
    fold.addEventListener('transitionend', function done(event) {
      if (event.target !== fold || event.propertyName !== 'height') return;
      fold.removeEventListener('transitionend', done);
      clearTimeout(fold._settle);
      settle();
    });
    fold._settle = setTimeout(settle, 450);        // a transition that never ends (a hidden tab) still settles
  }

  // A proof waiting on him (GET /console/api/proofs/open): its picture or clip as large as the page allows, the others
  // as a strip under it, its own buttons on the bar. What it shows and what Approve does sit behind More. Disapprove and
  // Comment open a box in place; his words go with the press.
  const shotSrc = (key, n) => `${apiBase()}/proofs/picture?key=${encodeURIComponent(key)}&n=${Number(n)}`;
  function shotHTML(key, p, caption = false) {
    const src = esc(shotSrc(key, p.n));
    return `<div class="shot is-coming" data-shot="${Number(p.n)}">${p.kind === 'clip' ? `<video src="${src}#t=0.001" controls playsinline preload="metadata"></video>`
      : `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${text(p.caption || '')}"></a>`}${caption && p.caption ? `<p class="shot-caption">${text(p.caption)}</p>` : ''}</div>`;
  }
  function proofHtml(proof) {
    const key = esc(proof.key);
    const uid = `proof-${key}-${++seq}`;
    const pics = proof.pictures || [];
    const thumb = (p, i) => `<button class="shot-thumb" type="button" data-proof-shot="${Number(p.n)}" aria-pressed="${i === 0}" aria-label="${text(p.caption || proof.title)}">
        ${p.kind === 'clip' ? `<video src="${esc(shotSrc(proof.key, p.n))}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${esc(shotSrc(proof.key, p.n))}" alt="" loading="lazy">`}
      </button>`;
    const name = wholeName(proof.title, proof.about);
    const about = proof.about && proof.about !== name ? proof.about : '';
    const atRest = about && mayBeCut(name);     // a name that may be cut has its words with it, under the pictures
    const more = [about && !atRest ? `<p class="acard-part">${lines(proof.about)}</p>` : '', proof.on_approve ? `<p class="acard-part">${lines(proof.on_approve)}</p>` : ''].join('');
    const foldId = more ? `${uid}-fold` : '';
    const labels = proof.labels || { approve: 'Approve', disapprove: 'Disapprove', comment: 'Comment' };
    return `<article class="acard kind-proof" data-proof-key="${key}" aria-labelledby="${uid}-head">
      <div class="decide-scroll">
        <h2 class="decide-name" id="${uid}-head">${text(name)}</h2>
        ${factsHTML(['Proof', formatTime(proof.at)])}
        ${pics.length ? `<div class="shots">${shotHTML(proof.key, pics[0])}${pics.length > 1 ? `<div class="shot-strip">${pics.map(thumb).join('')}</div>` : ''}</div>` : ''}
        ${atRest ? `<div class="acard-body"><p class="acard-part">${lines(about)}</p></div>` : ''}
        ${foldHTML(foldId, more)}
      </div>
      <footer class="decide-bar">
        <div class="decision-note acard-edit proof-words" hidden>
          <textarea aria-label="${text(labels.comment)}" rows="3"></textarea>
          <button class="button button-primary" type="button" data-proof-send>${text(labels.comment)}</button>
        </div>
        <div class="acard-actions">
          <button class="button button-primary" type="button" data-proof-verdict="approve">${text(labels.approve)}</button>
          <button class="button button-quiet" type="button" data-proof-words="disapprove" aria-expanded="false">${text(labels.disapprove)}</button>
          <button class="button button-quiet" type="button" data-proof-words="comment" aria-expanded="false">${text(labels.comment)}</button>
          ${foldId ? moreHTML(foldId) : ''}
        </div>
      </footer>
    </article>`;
  }

  // One of the strip becomes the large one, with its caption now that he picked it.
  function pickShot(button, proof) {
    const card = button.closest('.acard');
    const old = card?.querySelector('.shot');
    const n = Number(button.dataset.proofShot);
    const p = (proof?.pictures || []).find(x => Number(x.n) === n);
    if (!old || !p) return;
    card.querySelectorAll('[data-proof-shot]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    const box = document.createElement('template');
    box.innerHTML = shotHTML(proof.key, p, true);
    const fresh = box.content.firstElementChild;
    fresh.style.minHeight = `${old.offsetHeight}px`;      // the strip under it stays where it is until the picture is in
    old.replaceWith(fresh);
    const media = fresh.querySelector('img, video');
    const settle = () => { fresh.style.minHeight = ''; };
    media.addEventListener(p.kind === 'clip' ? 'loadeddata' : 'load', settle, { once: true });
    media.addEventListener('error', settle, { once: true });
  }

  // Disapprove or Comment: the box opens in place, its send button named as the press; the same button closes it.
  function toggleWords(button) {
    const card = button.closest('.acard');
    const note = card?.querySelector('.proof-words');
    if (!note) return;
    const kind = button.dataset.proofWords;
    const open = note.hidden || note.dataset.kind !== kind;
    card.querySelectorAll('[data-proof-words]').forEach(b => {
      b.dataset.label = b.dataset.label || b.textContent.trim();
      const on = open && b === button;
      b.setAttribute('aria-expanded', String(on));
      b.textContent = on ? 'Cancel' : b.dataset.label;
    });
    note.hidden = !open;
    if (open) {
      note.dataset.kind = kind;
      const send = note.querySelector('[data-proof-send]');
      send.textContent = button.dataset.label;
      note.querySelector('textarea').setAttribute('aria-label', button.dataset.label);
      note.querySelector('textarea').focus();
    }
  }

  return { html, cardOf, foldAway, toggleFold, proofHtml, pickShot, toggleWords };
}
