// An approval as the card the owner gets on Telegram (the owner asked for approvals on the
// console to be formatted the same way as on Telegram, with more room for a better layout). The gateway serves each waiting ask's card as data (askcard.card_view): the headline,
// the action's own words part by part, the trigger line, the conversation behind More, the question and
// its answers, the buttons with what each does. This draws it: the same order, the same words, the same
// buttons; an email laid out as an email, the conversation as a thread, Edit as a box that opens in place.
// No words are added or reworded here, and none are cut. Loaded by console.js, which hands over its helpers.

const KIND_ICON = { email: 'mail', message: 'chat', calendar: 'calendar', web: 'web', code: 'code',
  access: 'permissions', question: 'bubble', other: 'approvals' };

// The trigger line's own mark, drawn as the console's line icon for it (a reply, a coding run, the
// calendar, a goal, a schedule); any other mark is shown as the card has it.
const MARK_ICON = { '\u21a9': 'undo', '\ud83d\udd27': 'code', '\ud83d\udcc5': 'calendar', '\ud83c\udfaf': 'goal', '\u23f0': 'timers' };

export function initApprovalCards(ctx) {
  const { escapeHTML: esc, icon, avatar, apiBase, scopeChips } = ctx;
  const text = value => esc(String(value ?? ''));
  const lines = value => `<span class="acard-text">${text(value)}</span>`;
  let seq = 0;
  // The bot's own picture on its lines; a bot with none shows its mark instead.
  document.addEventListener('error', event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.matches('.acard-msg-mark')) {
      img.replaceWith(Object.assign(document.createElement('span'), { className: 'acard-msg-mark is-mark', innerHTML: icon('system') }));
    }
  }, true);

  // The trigger line as the card has it ("↩ Dana Lee: ... · 5:04 PM"): its mark in a small tile, its words.
  function triggerLine(line) {
    const value = String(line || '');
    if (!value.trim()) return '';
    const m = value.match(/^(\S{1,3})\s+([\s\S]*)$/);
    const mark = m && !/[\p{L}\p{N}]/u.test(m[1]) ? m[1] : '';
    const rest = mark ? m[2] : value;
    return `<p class="acard-trigger">${mark ? `<span class="acard-trig-mark" aria-hidden="true">${MARK_ICON[mark] ? icon(MARK_ICON[mark]) : text(mark)}</span>` : ''}${lines(rest)}</p>`;
  }

  // The action's words in the card's own order; an email's parts laid out as an email, a message as a message.
  function words(card) {
    const email = card.email;
    const message = card.message;
    const parts = card.words || [];
    if (email) {
      const out = parts.map(part => {
        if (part === email.body) return `<div class="acard-mail-body">${lines(part)}</div>`;
        if (email.subject && part.startsWith(email.subject)) {
          const [subject, ...rest] = part.split('\n');
          return `<div class="acard-mail-head"><span class="acard-mail-subject">${text(subject)}</span>${rest.length ? `<span class="acard-mail-to">${text(rest.join('\n'))}</span>` : ''}</div>`;
        }
        return `<p class="acard-part">${lines(part)}</p>`;
      });
      return `<div class="acard-mail">${out.join('')}</div>`;
    }
    return parts.map(part => message && part === message.words
      ? `<div class="acard-message">${lines(part)}</div>`
      : `<p class="acard-part">${lines(part)}</p>`).join('');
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
    const extra = (card.words_opened || []).filter(part => !shown.has(part));
    const parts = [];
    if ((card.conversation || []).length) parts.push(thread(card));
    else if (card.trigger_opened && card.trigger_opened !== card.trigger_line) parts.push(triggerLine(card.trigger_opened));
    if (extra.length) parts.push(`<div class="acard-opened">${extra.map(part => `<p class="acard-part">${lines(part)}</p>`).join('')}</div>`);
    for (const piece of card.more_follow || []) parts.push(`<p class="acard-part">${lines(piece)}</p>`);
    const scopes = (request.scopes || []).length ? `<div class="acard-machinery">${scopeChips(request.scopes)}</div>` : '';
    if (scopes) parts.push(scopes);
    return parts.join('');
  }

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
    if (foldId) out.push(`<button class="button button-quiet acard-more" type="button" data-card-more aria-expanded="false" aria-controls="${foldId}"><span>More</span></button>`);
    return out.join('');
  }

  function html(request, index = 0, { selected = false } = {}) {
    const card = request.card;
    const id = esc(request.id);
    const uid = `${id}-${++seq}`;          // the same ask can be drawn on two pages at once
    const foldBody = fold(card, request);
    const foldId = foldBody ? `acard-fold-${uid}` : '';
    const question = card.question && !(card.words || []).some(part => part.includes(card.question)) && !String(card.headline || '').includes(card.question)
      ? `<p class="acard-question">${lines(card.question)}</p>` : '';
    const body = `${words(card)}${question}${triggerLine(card.trigger_line)}`;
    return `<article class="acard kind-${esc(card.kind)}${selected ? ' is-selected' : ''}" data-request-id="${id}" data-waiting-index="${index}" tabindex="0" aria-labelledby="acard-head-${uid}">
      <header class="title-bar acard-bar">
        <span class="acard-mark kind-${esc(card.kind)}" aria-hidden="true">${icon(KIND_ICON[card.kind] || 'approvals')}</span>
        <h3 class="acard-head" id="acard-head-${uid}">${text(card.headline)}</h3>
      </header>
      ${body ? `<div class="acard-body">${body}</div>` : ''}
      ${foldId ? `<div class="acard-fold" id="${foldId}" data-open="false"><div class="acard-fold-inner">${foldBody}</div></div>` : ''}
      <div class="decision-note acard-edit" hidden>
        <textarea aria-label="${card.takes_words ? 'Your answer' : 'Your change'}" rows="3"></textarea>
        <button class="button button-primary" type="button" data-decision="edit">${card.takes_words ? 'Answer' : 'Change'}</button>
      </div>
      <footer class="acard-actions">${buttons(card, foldId)}</footer>
    </article>`;
  }

  // A card answered (here or on Telegram) folds away before the list is drawn again.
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
  // over the same time (approvalcard.css), and at the end an open fold goes back to its own height, so nothing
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
    const to = open ? inner.getBoundingClientRect().height : 0;
    fold.style.height = `${from}px`;
    fold.offsetHeight;                              // the start, drawn, so the change runs from it
    fold.style.height = `${to}px`;
    const settle = () => { if (fold.dataset.open === String(open)) fold.style.height = ''; };
    fold.addEventListener('transitionend', function done(event) {
      if (event.target !== fold || event.propertyName !== 'height') return;
      fold.removeEventListener('transitionend', done);
      clearTimeout(fold._settle);
      settle();
    });
    fold._settle = setTimeout(settle, 450);        // a transition that never ends (a hidden tab) still settles
  }

  // A proof waiting on him (GET /console/api/proofs/open), drawn as the card he gets on Telegram: its pictures as
  // thumbnails that open larger in place, its caption as the headline, then its own buttons. What it shows and what
  // Approve does sit behind More. Disapprove and Comment open a box in place; his words go with the press.
  function proofHtml(proof) {
    const key = esc(proof.key);
    const uid = `proof-${key}-${++seq}`;
    const src = n => esc(`${apiBase()}/proofs/picture?key=${encodeURIComponent(proof.key)}&n=${Number(n)}`);
    const pics = proof.pictures || [];
    const thumb = p => `<button class="proof-thumb" type="button" data-proof-shot="${Number(p.n)}" aria-expanded="false" aria-controls="${uid}-big" aria-label="${text(p.caption || proof.title)}">
        ${p.kind === 'clip' ? `<video src="${src(p.n)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${src(p.n)}" alt="" loading="lazy">`}
      </button>`;
    const more = [proof.about ? `<p class="acard-part">${lines(proof.about)}</p>` : '', proof.on_approve ? `<p class="acard-part">${lines(proof.on_approve)}</p>` : ''].join('');
    const foldId = more ? `${uid}-fold` : '';
    const labels = proof.labels || { approve: 'Approve', disapprove: 'Disapprove', comment: 'Comment' };
    return `<article class="acard kind-proof" data-proof-key="${key}" tabindex="0" aria-labelledby="${uid}-head">
      <header class="title-bar acard-bar">
        <span class="acard-mark kind-proof" aria-hidden="true">${icon('image')}</span>
        <h3 class="acard-head" id="${uid}-head">${text(proof.title)}</h3>
      </header>
      ${pics.length ? `<div class="proof-shots">${pics.map(thumb).join('')}</div>
      <div class="proof-big" id="${uid}-big" data-open="false"><div class="proof-big-inner"></div></div>` : ''}
      ${foldId ? `<div class="acard-fold" id="${foldId}" data-open="false"><div class="acard-fold-inner">${more}</div></div>` : ''}
      <div class="decision-note acard-edit proof-words" hidden>
        <textarea aria-label="${text(labels.comment)}" rows="3"></textarea>
        <button class="button button-primary" type="button" data-proof-send>${text(labels.comment)}</button>
      </div>
      <footer class="acard-actions">
        <button class="button button-primary" type="button" data-proof-verdict="approve">${text(labels.approve)}</button>
        <button class="button button-quiet" type="button" data-proof-words="disapprove" aria-expanded="false">${text(labels.disapprove)}</button>
        <button class="button button-quiet" type="button" data-proof-words="comment" aria-expanded="false">${text(labels.comment)}</button>
        ${foldId ? `<button class="button button-quiet acard-more" type="button" data-card-more aria-expanded="false" aria-controls="${foldId}"><span>More</span></button>` : ''}
      </footer>
    </article>`;
  }

  // A thumbnail opens its picture larger in place, under the row of thumbnails; the same one again closes it.
  function toggleShot(button, proof) {
    const card = button.closest('.acard');
    const big = card?.querySelector('.proof-big');
    if (!big) return;
    const n = Number(button.dataset.proofShot);
    const open = !(big.dataset.open === 'true' && big.dataset.shot === String(n));
    card.querySelectorAll('[data-proof-shot]').forEach(b => b.setAttribute('aria-expanded', String(open && b === button)));
    if (open) {
      const p = (proof?.pictures || []).find(x => Number(x.n) === n) || { kind: button.querySelector('video') ? 'clip' : 'photo' };
      const url = `${apiBase()}/proofs/picture?key=${encodeURIComponent(card.dataset.proofKey)}&n=${n}`;
      big.firstElementChild.innerHTML = `${p.kind === 'clip' ? `<video src="${esc(url)}" controls playsinline></video>` : `<img src="${esc(url)}" alt="">`}${p.caption ? `<p class="proof-caption">${text(p.caption)}</p>` : ''}`;
      big.dataset.shot = String(n);
    }
    big.dataset.open = String(open);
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

  return { html, foldAway, toggleFold, proofHtml, toggleShot, toggleWords };
}
