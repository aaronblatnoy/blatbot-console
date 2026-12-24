"""The approval card check: an ask on the console is the card the owner gets on Telegram.

The owner asked (2026-12-12) for approvals on the console to be formatted the same way as on
Telegram, with more room for a better layout.

The gateway serves each waiting ask's card as data on /console/api/requests?state=pending (the `card`
field, askcard.card_view). This check answers that endpoint with made-up cards in exactly that shape
(e2e/cards_stub.json: an email, a web step, a question with answers, an ask with a conversation behind
More; invented people only) and records every decision the page posts, and reads the page headless
(WebKit when it is installed, as the owner uses Safari). Everything else the page asks for goes to the
run's own backend. It checks:

  C1  each card shows the card's headline, its words whole in the card's order, and its trigger line;
  C2  the buttons are the card's buttons, in its order, named as on Telegram (an answer by its whole words);
  C3  each button posts the decision the same tap makes (yes, no, draft, always, an answer by number,
      an edit with his words, a question answered in words), and a settled card folds away;
  C4  More opens with an animation: the conversation as a thread (oldest first, the bot's lines marked,
      the one that started it marked), the scope chips last; none of it shows at rest;
  C5  nothing is cut (no ellipsis) and at 390 nothing scrolls sideways;
  C6  the Overview's waiting block draws the same cards;
  C7  with no card served (a gateway from before), the page draws the asks the way it did.
"""
import base64
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

FRONTEND = sys.argv[1]
HERE = Path(__file__).resolve().parent
CARDS = json.loads((HERE / 'cards_stub.json').read_text())
SHOTS = Path.home() / 'scratch/card-shots'
SHOTS.mkdir(parents=True, exist_ok=True)
results = []


def check(number, title, fn):
    try:
        fn()
        results.append(True)
        print(f'PASS C{number}. {title}', flush=True)
    except Exception as e:  # noqa: BLE001
        results.append(False)
        print(f'FAIL C{number}. {title}: {type(e).__name__}: {str(e)[:600]}', flush=True)


def main():
    with sync_playwright() as pw:
        try:
            browser = pw.webkit.launch(headless=True)
        except Exception:
            browser = pw.chromium.launch(headless=True)
        print(f'card check in {browser.browser_type.name}', flush=True)
        posted = []
        served = {'cards': True, 'pending': list(CARDS)}

        def requests_route(route):
            req = route.request
            if req.method != 'GET' or 'state=pending' not in req.url:
                return route.continue_()
            rows = [dict(r) for r in served['pending']]
            if not served['cards']:
                for r in rows:
                    r.pop('card', None)
            route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))

        def decide_route(route):
            body = json.loads(route.request.post_data or '{}')
            posted.append(body)
            line = {'draft': 'In your drafts. Not sent.', 'always': 'Always allowed: email to Dana Whitfield'}.get(body.get('decision'), '')
            # The ask is settled: it is no longer waiting.
            served['pending'] = [r for r in served['pending'] if str(r['id']) != str(body.get('id'))]
            route.fulfill(status=200, content_type='application/json',
                          body=json.dumps({'ok': True, 'state': 'approved', 'line': line, 'error': ''}))

        def open_page(width, path='/console/approvals', proofs=None, picture=None):
            context = browser.new_context(viewport={'width': width, 'height': 900 if width > 500 else 844})
            page = context.new_page()
            page.set_default_timeout(12000)
            page.route('**/console/api/requests?*', requests_route)
            page.route('**/console/api/requests/decide', decide_route)
            if proofs is not None:
                page.route('**/console/api/proofs/open*', lambda route: route.fulfill(status=200, content_type='application/json', body=json.dumps({'proofs': proofs})))
                page.route('**/console/api/proofs/picture*', picture)
            page.goto(FRONTEND + path)
            page.wait_for_selector('#main [data-view]:not([hidden]) [data-decide-open], #main [data-view]:not([hidden]) .acard, #main [data-view]:not([hidden]) .approval-row')
            page.wait_for_timeout(500)
            return context, page

        def rows(page):
            return page.locator('#approvals [data-decide-open]')

        def card_of(page, rid):
            # The decision view: an ask is opened from its row and drawn beside the list.
            page.locator(f'#approvals [data-decide-open="ask-{rid}"]').click()
            card = page.locator(f'#approvals .decide-item:not(.is-out)[data-request-id="{rid}"]')
            expect(card).to_have_count(1)
            page.wait_for_timeout(320)
            return card

        def by_kind(kind):
            return next(r for r in CARDS if r['card']['kind'] == kind)

        def c1():
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400)
            expect(rows(page)).to_have_count(len(CARDS))
            # the first one is open on arrival, one at a time
            expect(page.locator('#approvals .decide-item')).to_have_count(1)
            assert 'ask-' + page.locator('#approvals .decide-item').get_attribute('data-request-id') == rows(page).first.get_attribute('data-decide-open')
            for r in CARDS:
                c = r['card']
                el = card_of(page, r['id'])
                assert el.locator('.decide-name').inner_text().strip() == c['headline'], (el.locator('.decide-name').inner_text(), c['headline'])
                body = el.locator('.acard-body').inner_text() if el.locator('.acard-body').count() else ''
                assert body or not (c['words'] or c['trigger_line']), 'the card has words but no body'
                if not c.get('email'):
                    at = -1
                    for part in c['words']:
                        for line in [x for x in part.split('\n') if x.strip()]:
                            found = body.find(line.strip(), at + 1)
                            assert found > at, ('a word part is missing or out of order', line, body)
                            at = found
                if c['trigger_line']:
                    shown = ' '.join(el.locator('.acard-trigger').first.inner_text().split())
                    assert ' '.join(c['trigger_line'].split()).endswith(shown.lstrip('↩ ').strip()) or ' '.join(c['trigger_line'].split()) == shown, (shown, c['trigger_line'])
            mail = card_of(page, by_kind('email')['id'])
            letter = by_kind('email')['card']['email']
            assert mail.locator('.letter-words').inner_text().strip() == letter['body'].strip()
            fields = mail.locator('.letter-to').inner_text()
            for want in ('Dana Whitfield', letter['subject'], *[p['address'] for p in letter['to'] + letter['cc']]):
                assert want in fields, (want, fields)
            page.screenshot(path=str(SHOTS / 'cards-1400.png'), full_page=True)
            context.close()

        def c2():
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400)
            for r in CARDS:
                c = r['card']
                want = [((c['answers'][b['answer']] if b['does'] == 'answer' else b['label'])) for b in c['buttons'] if b['does'] != 'more']
                if c['takes_words'] and not any(b['does'] == 'edit' for b in c['buttons']):
                    want.append('Answer')
                shown = [t.strip() for t in card_of(page, r['id']).locator('.acard-actions button:not([data-card-more])').all_inner_texts()]
                assert shown == want, (r['id'], shown, want)
            context.close()

        def c3():
            served.update(cards=True, pending=list(CARDS))
            posted.clear()
            context, page = open_page(1400)
            mail, web, question = by_kind('email'), by_kind('web'), by_kind('question')
            # Edit opens a box in place; his words go as the edit.
            card_of(page, web['id']).locator('[data-show-edit]').click()
            box = card_of(page, web['id']).locator('.decision-note textarea')
            expect(box).to_be_visible()
            box.fill('use the reset link on the second sign-in page')
            card_of(page, web['id']).locator('.decision-note [data-decision=edit]').click()
            page.wait_for_timeout(700)
            assert posted[-1] == {'id': int(web['id']), 'decision': 'edit', 'note': 'use the reset link on the second sign-in page'}, posted
            # An answer by its number.
            card_of(page, question['id']).locator('[data-card-answer="1"]').click()
            page.wait_for_timeout(700)
            assert posted[-1] == {'id': int(question['id']), 'decision': 'answer', 'answer': 1}, posted
            context.close()
            # The verb, Skip, Draft and Always allow on an email card; each a fresh page with the card waiting.
            for selector, want in (('[data-decision=yes]', {'decision': 'yes'}), ('[data-decision=no]', {'decision': 'no'}),
                                   ('[data-card-choice=always]', {'decision': 'always'})):
                served.update(cards=True, pending=list(CARDS))
                context, page = open_page(1400)
                card = card_of(page, mail['id'])
                card.locator(selector).click()
                page.wait_for_timeout(700)
                assert posted[-1] == {'id': int(mail['id']), **want}, (selector, posted[-1])
                # settled: its row is gone and the next one is open in its place
                expect(page.locator(f'#approvals [data-decide-open="ask-{mail["id"]}"]')).to_have_count(0)
                expect(page.locator('#approvals .decide-item:not(.is-out)')).to_have_count(1)
                context.close()
            draftable = dict(mail, card=dict(mail['card'], buttons=[{'label': 'Send', 'does': 'yes', 'row': 0}, {'label': 'Draft', 'does': 'draft', 'row': 0},
                                                                     {'label': 'Skip', 'does': 'skip', 'row': 0}, {'label': 'Edit', 'does': 'edit', 'row': 0}]))
            served.update(cards=True, pending=[draftable])
            context, page = open_page(1400)
            card_of(page, mail['id']).locator('[data-card-choice=draft]').click()
            page.wait_for_timeout(700)
            assert posted[-1] == {'id': int(mail['id']), 'decision': 'draft'}, posted[-1]
            context.close()
            # A question answered in his words: the Answer box.
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400)
            card = card_of(page, question['id'])
            card.locator('[data-show-edit]').click()
            expect(card.locator('[data-show-edit]')).to_have_text('Cancel')     # one button sends; this one closes
            card.locator('.decision-note textarea').fill('the backup one, please')
            card.locator('.decision-note [data-decision=edit]').click()
            page.wait_for_timeout(700)
            assert posted[-1] == {'id': int(question['id']), 'decision': 'answer', 'note': 'the backup one, please'}, posted[-1]
            context.close()

        def c4():
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400)
            talk = next(r for r in CARDS if r['card']['conversation'])
            card = card_of(page, talk['id'])
            fold = card.locator('.acard-fold')
            assert fold.evaluate('el => el.getBoundingClientRect().height') < 1, 'More is closed at rest'
            assert card.locator('.acard-msg').evaluate_all('els => els.filter(e => e.getBoundingClientRect().height > 1 && e.closest(".acard-fold").dataset.open === "true").length') == 0
            card.locator('[data-card-more]').click()
            page.wait_for_timeout(450)
            assert fold.evaluate('el => el.getBoundingClientRect().height') > 40
            msgs = card.locator('.acard-msg')
            expect(msgs).to_have_count(len(talk['card']['conversation']))
            for i, m in enumerate(talk['card']['conversation']):
                item = msgs.nth(i)
                assert m['words'] in item.inner_text(), (m['words'], item.inner_text())
                assert ('is-bot' in item.get_attribute('class')) == m['bot']
                assert ('is-start' in item.get_attribute('class')) == m['started']
            expect(card.locator('[data-card-more]')).to_have_text('Hide')
            # The machinery is last inside More.
            web = card_of(page, by_kind('web')['id'])
            if by_kind('web').get('scopes'):
                assert web.locator('.acard-fold .acard-machinery .tag').count() >= 1
                assert web.locator('.acard-body .tag, .facts .tag').count() == 0
            page.screenshot(path=str(SHOTS / 'cards-more-1400.png'), full_page=True)
            context.close()

        def c5():
            for width in (1400, 390):
                served.update(cards=True, pending=list(CARDS))
                context, page = open_page(width)
                page.locator('#approvals [data-decide-open]').first.click()
                page.wait_for_timeout(400)
                for b in page.locator('#approvals [data-card-more]').all():
                    b.click()
                page.wait_for_timeout(450)
                text = page.locator('#approvals .decide-pane').inner_text()     # what is open is whole; a row may end in a visible …
                assert '…' not in text and '...' not in text
                assert not page.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth + 1'), 'scrolls sideways'
                cut = page.evaluate("""() => [...document.querySelectorAll('#approvals .acard *')].filter(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).length""")
                assert cut == 0
                page.screenshot(path=str(SHOTS / f'cards-open-{width}.png'), full_page=True)
                context.close()

        def c6():
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400, '/console/overview')
            block = page.locator('#home-now')
            # one row each at rest; it opens in place to the same words and the same buttons
            expect(block.locator('.list > .ln:has(.acard)')).to_have_count(len(CARDS))
            for r in CARDS:
                row = block.locator(f'.ln:has(.acard[data-request-id="{r["id"]}"])')
                assert r['card']['headline'].startswith(row.locator('.ln-what > b').inner_text().strip()) or row.locator('.ln-what > b').inner_text().strip() == r['card']['headline']
                assert row.locator('.ln-open').evaluate('el => el.getBoundingClientRect().height') < 1
                row.locator('.ln-row').click(); page.wait_for_timeout(400)
                expect(row.locator('.acard-actions .button').first).to_be_visible()
                row.locator('.ln-row').click(); page.wait_for_timeout(400)
            context.close()

        def c7():
            served.update(cards=False, pending=list(CARDS))
            context, page = open_page(1400)
            expect(rows(page)).to_have_count(len(CARDS))
            for name in ('Approve', 'Decline', 'Edit'):
                expect(page.locator('#approvals .decide-item .acard-actions button', has_text=name)).to_be_visible()
            context.close()

        def c8():
            # Up, down, j and k step through the asks in place; the buttons at the top right do the same.
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(1400)
            order = [k.removeprefix('ask-') for k in rows(page).evaluate_all('els => els.map(e => e.dataset.decideOpen)')]
            def shown():
                page.wait_for_timeout(330)
                return page.locator('#approvals .decide-item:not(.is-out)').get_attribute('data-request-id')
            assert shown() == order[0]
            for key, want in (('ArrowDown', 1), ('j', 2), ('k', 1), ('ArrowUp', 0), ('ArrowUp', 0)):
                page.keyboard.press(key)
                assert shown() == order[want], (key, shown(), order)
            page.locator('#approvals [data-decide-step="1"]').click()
            assert shown() == order[1]
            assert page.locator('#approvals [data-decide-step="-1"]').is_enabled()
            # what he is typing is kept while the list is read again
            web = by_kind('web')
            card = card_of(page, web['id'])
            card.locator('[data-show-edit]').click()
            card.locator('.decision-note textarea').fill('only the second page')
            page.locator('#refresh-approvals').click()
            page.wait_for_timeout(700)
            expect(card.locator('.decision-note textarea')).to_have_value('only the second page')
            # y answers the open one
            page.locator('#approvals [data-decide-open]').first.focus()
            page.keyboard.press('y')
            page.wait_for_timeout(700)
            assert posted[-1] == {'id': int(web['id']), 'decision': 'yes', 'note': 'only the second page'} or posted[-1] == {'id': int(web['id']), 'decision': 'yes'}, posted[-1]
            context.close()

        def c9():
            # Too narrow for both: the list, then the decision, and back.
            served.update(cards=True, pending=list(CARDS))
            context, page = open_page(390)
            expect(page.locator('#approvals .decide-side')).to_be_visible()
            expect(page.locator('#approvals .decide-pane')).to_be_hidden()
            page.locator('#approvals [data-decide-open]').nth(1).click()
            page.wait_for_timeout(330)
            expect(page.locator('#approvals .decide-side')).to_be_hidden()
            expect(page.locator('#approvals .decide-item .acard-actions .button').first).to_be_visible()
            page.locator('#approvals [data-decide-back]').click()
            expect(page.locator('#approvals .decide-side')).to_be_visible()
            context.close()

        def c10():
            # Nothing is cut without a sign (2026-12-23): a row's name is whole, or ends on a whole word and a visible …;
            # what is open has its whole name and its whole words.
            LONG = 'Move the greenhouse opening to the second Saturday in May and tell everyone who said they would come to the first one'
            first = json.loads(json.dumps(CARDS[0])); first['card']['headline'] = LONG
            served.update(cards=True, pending=[first, *CARDS[1:]])
            for width in (1400, 390):
                context, page = open_page(width)
                for r in served['pending']:
                    name = page.locator(f'#approvals [data-decide-open="ask-{r["id"]}"] .ln-what > b').inner_text().strip()
                    whole = r['card']['headline'].removeprefix('Suggested task: ')
                    assert name == whole or (name.endswith('…') and whole.startswith(name[:-1]) and whole[len(name) - 1] in ' ,;:.'), (width, name, whole)
                page.locator(f'#approvals [data-decide-open="ask-{first["id"]}"]').click(); page.wait_for_timeout(400)
                head = page.locator('#approvals .decide-item:not(.is-out) .decide-name')
                assert head.inner_text().strip() == LONG
                assert head.evaluate('e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1')
                context.close()

        def c11():
            # A proof is there to be looked at: its picture stands large over its words, and one the gateway no longer
            # has says so and shows its words whole.
            PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR42mNkYPj/n4GBAQAJBAIA0wbUuwAAAABJRU5ErkJggg==')
            ABOUT = 'The greenhouse page on a phone and on a desk. ' * 6 + 'The last words of it.'
            def proof(key, title, n):
                return {'key': key, 'title': title, 'about': ABOUT, 'on_approve': '', 'at': time.time() - 3600, 'kind': 'deliverable', 'buttons': ['Approve', 'Disapprove', 'Comment'], 'labels': {'approve': 'Approve', 'disapprove': 'Disapprove', 'comment': 'Comment'},
                        'pictures': [{'n': i, 'kind': 'photo', 'caption': ''} for i in range(n)], 'commented': False, 'failed': False, 'withheld': False}
            served.update(cards=True, pending=[])
            proofs = [proof('one', 'Greenhouse page', 1), proof('many', 'Greenhouse page, three widths', 3), proof('gone', 'Greenhouse page, lost', 1)]
            for width in (1400, 390):
                context, page = open_page(width, proofs=proofs, picture=lambda route: route.fulfill(status=404, body='') if 'key=gone' in route.request.url else route.fulfill(status=200, content_type='image/png', body=PNG))
                for key, strip in (('one', 0), ('many', 3)):
                    if width < 500 and page.locator('#approvals [data-decide-back]').is_visible(): page.locator('#approvals [data-decide-back]').click()
                    page.locator(f'#approvals [data-decide-open="proof-{key}"]').click(); page.wait_for_timeout(600)
                    item = page.locator('#approvals .decide-item:not(.is-out)')
                    box = item.locator('.shot img').bounding_box()
                    assert box and box['height'] >= 1 and item.locator('.shot-thumb').count() == strip, (key, box)
                    assert item.locator('.shot').evaluate("e => { const f = e.closest('.acard').querySelector('.acard-fold'); return e.getBoundingClientRect().top < f.getBoundingClientRect().top; }")
                    expect(item.locator('.acard-fold')).to_have_attribute('data-open', 'false')
                if width < 500: page.locator('#approvals [data-decide-back]').click()
                page.locator('#approvals [data-decide-open="proof-gone"]').click()
                item = page.locator('#approvals .decide-item:not(.is-out)')
                expect(item.locator('.facts')).to_contain_text('Picture missing')
                page.wait_for_timeout(400)
                assert item.locator('.acard-fold').evaluate('e => e.clientHeight >= e.firstElementChild.offsetHeight && e.clientHeight > 60'), 'its words are clipped'
                assert 'The last words of it.' in item.inner_text()
                context.close()

        def c12():
            # The page stands at once: rows still being read are drawn as such, the parts that are in are drawn before the
            # slowest is, and with nothing waiting it says so. Never a bare panel.
            context = browser.new_context(viewport={'width': 1400, 'height': 900}); page = context.new_page(); page.set_default_timeout(12000)
            held, asked = [], []
            page.route('**/console/api/requests?*', lambda route: (asked.append(route.request.url), held.append(route)) if 'state=pending' in route.request.url else route.continue_())
            page.route('**/console/api/proofs/open*', lambda route: route.fulfill(status=200, content_type='application/json', body=json.dumps({'proofs': [{'key': 'one', 'title': 'Greenhouse page', 'about': 'It.', 'on_approve': '', 'at': time.time() - 60, 'kind': 'photo', 'buttons': [], 'pictures': [], 'commented': False, 'failed': False, 'withheld': False}]})))
            page.goto(FRONTEND + '/console/approvals')
            expect(page.locator('#approvals .rows-coming')).to_be_visible()
            expect(page.locator('#approvals [data-decide-open="proof-one"]')).to_be_visible()
            expect(page.locator('#approvals .decide-none')).to_have_count(0)
            page.wait_for_timeout(2200)
            assert len(asked) == 1, asked          # the same read, still on its way, is not asked for twice
            for route in held: route.fulfill(status=200, content_type='application/json', body='[]')
            expect(page.locator('#approvals .rows-coming')).to_have_count(0)
            context.close()
            for body, status, word in (('[]', 200, 'Nothing waiting'), ('{"error": "no"}', 400, 'Not loaded')):
                context = browser.new_context(viewport={'width': 1400, 'height': 900}); page = context.new_page(); page.set_default_timeout(12000)
                errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
                page.route('**/console/api/requests?*', lambda route: route.fulfill(status=status, content_type='application/json', body=body))
                page.route('**/console/api/proofs/open*', lambda route: route.fulfill(status=200, content_type='application/json', body='{"proofs": []}'))
                page.route('**/console/api/schedules*', lambda route: route.fulfill(status=200, content_type='application/json', body='{"schedules": []}'))
                page.goto(FRONTEND + '/console/approvals')
                expect(page.locator('#approvals .decide-none h2')).to_have_text(word)
                assert not errors, errors
                context.close()

        check(12, 'The page stands at once with rows still coming, asks for nothing twice, and says so when nothing waits or it could not load', c12)
        check(10, 'Nothing is cut without a sign: a row ends in a visible … on a whole word; an opened ask has its whole name', c10)
        check(11, 'A proof shows its picture over its words; one that is gone says so, with its words whole', c11)
        check(1, "Each card shows the card's headline, its words whole in order, and its trigger line", c1)
        check(2, "The buttons are the card's own, in its order, named as on Telegram", c2)
        check(3, 'Each button posts the decision the same tap makes, and a settled card folds away', c3)
        check(4, 'More opens with an animation: the conversation as a thread, the machinery last; none of it at rest', c4)
        check(5, 'Nothing is cut and at 390 nothing scrolls sideways', c5)
        check(6, "The Overview's waiting block is a row for each ask that opens to the same card", c6)
        check(7, 'With no card served an ask is drawn from its own record, with Approve, Decline and Edit', c7)
        check(8, 'Up, down, j and k step in place; typed words survive a refresh; y answers the open one', c8)
        check(9, 'In a narrow window the list and the decision are two steps', c9)
        browser.close()
    passed = sum(results)
    print(f'\ncards: {passed}/{len(results)} passed', flush=True)
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
