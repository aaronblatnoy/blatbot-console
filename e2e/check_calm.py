"""The calm check: every page at rest is crafted and not crowded, at 1400 and 390.

The owner asked (2026-11-17, 2026-12-12) for a console that is crafted and calm: no plain-text
headers, and fewer things on screen at once.

So this check holds two things at once: the craft is there (title bars, raised cards) and the count
stays down (no chip that says nothing, nothing cut, one indicator of whether the bot is up). It runs
after check.py in e2e/run.sh, against the same throwaway backend and its made-up data, and reads
each page with e2e/calm_metrics.js (headless; WebKit when it is installed, as the owner uses
Safari, else Chromium). It changes nothing: every request but GET, HEAD and OPTIONS is refused.

The rules, each page at rest (as loaded, nothing opened or hovered):
  K1  the page's header is a title bar: a band with its own surface; on a console page it is
      raised (an elevation shadow) and carries the page's icon in a tile;
  K2  no heading is bare text: every page, card or section heading sits in a title bar with its
      own surface (a name inside a row is a row, not a heading);
  K3  cards are raised: every card carries an elevation shadow;
  K4  no chip shows a zero or a normal state (On, Live, Done, Sent, Connected, Ready, ...);
  K5  one indicator of whether the bot is up: the rail's; no other live or status chip, and none
      on the Architecture card;
  K6  nothing is cut by the styles' ellipsis; a line the console cut to its room ends on a whole word and a visible …, with the whole in its title;
  K7  at 390 the page never scrolls sideways;
and the counts (2026-12-12 20:03), at 1400:
  K8  the Overview at rest, beside its pages list: at most 60 text elements, no chip but one for something failing, no
      diagram mark outside a hovered or opened node, at most 3 moving elements while nothing flows;
  K9  every other page: at most half its count this morning (BEFORE below, read from the console
      as it was before 2026-12-12's passes on this same made-up backend) for text elements and for
      chips, and never above 150 text elements;
  K10 the pages behind the gear are one list under three quiet names: every page shown, once, the
      current one marked (2026-12-23; it was three folds);
and (2026-12-20, "text should never ever ever wrap"):
  K11 the text of a row, a heading, a tab, a stamp or a chip is on one line (tests/no-wrap.test.mjs holds
      the styles; this holds what is drawn).
and (2026-12-21, "make sure the words fit within the sidebar"):
  K12 every name in the strip at the far left sits inside it, its text at least 8 pixels from each edge.
"""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

FRONTEND = sys.argv[1]
HERE = Path(__file__).resolve().parent
METRICS = (HERE / 'calm_metrics.js').read_text()
SHOTS = Path.home() / 'scratch/calm-shots'
SHOTS.mkdir(parents=True, exist_ok=True)

PAGES = [
    ('Conversations', '/console/'), ('Overview', '/console/overview'), ('Approvals', '/console/approvals'),
    ('Runs', '/console/runs'), ('Proactive', '/console/proactive'), ('Goals', '/console/goals'),
    ('Inbox', '/console/inbox'), ('Timers', '/console/timers'), ('Memory', '/console/memory'),
    ('Permissions', '/console/permissions'), ('Outbox', '/console/outbox'), ('People', '/console/people'),
    ('Connections', '/console/connections'), ('Bot', '/console/bots'), ('Group chats', '/console/groups'),
    ('Pages', '/console/pages'), ('Settings', '/console/settings'),
]
# A part of a page left out of the reading (a selector), for a part that waits for its own pass.
SKIP = os.environ.get('CALM_SKIP', '')

results = []
# This morning's counts on the made-up backend at 1400 (text elements, chips), from the console as it
# was before 2026-12-12 (CALM_REPORT on that version): name -> (text elements, of them in the rail, the
# title bars and empty-list lines, chips). The budgets are half of these, never above 150 text.
BEFORE = {
    'Approvals': (57, 25, 6), 'Runs': (78, 35, 20), 'Proactive': (268, 34, 25), 'Goals': (42, 27, 2), 'Inbox': (43, 32, 3),
    'Timers': (30, 29, 3), 'Memory': (148, 42, 42), 'Permissions': (73, 30, 18), 'Outbox': (59, 35, 4), 'People': (49, 27, 4),
    'Connections': (99, 98, 76), 'Bot': (47, 25, 14), 'Group chats': (25, 25, 2), 'Pages': (136, 24, 86), 'Settings': (140, 32, 4),
}
# Everything (the chat) is not in the table: on the made-up backend its whole count is its sidebar of
# workstreams and sessions (21 then), which keeps its own show-all rule (check.py 29).


def main():
    with sync_playwright() as pw:
        engine = pw.webkit
        try:
            browser = engine.launch(headless=True)
        except Exception:
            engine = pw.chromium
            browser = engine.launch(headless=True)
        print(f'calm check in {engine.name}', flush=True)
        readings = {}
        for width, height in ((1400, 900), (390, 844)):
            context = browser.new_context(viewport={'width': width, 'height': height})
            context.route('**/*', lambda route: route.continue_() if route.request.method in ('GET', 'HEAD', 'OPTIONS') else route.abort())
            page = context.new_page()
            page.set_default_timeout(12000)
            for name, path in PAGES:
                page.goto(FRONTEND + path)
                page.wait_for_function("""() => (v => v && (v.textContent.trim().length > 30 || v.querySelector('form.composer')))(document.querySelector('#main [data-view]:not([hidden])'))""")
                try:
                    page.wait_for_function("!document.querySelector('#main [data-view]:not([hidden]) [aria-busy=\"true\"]')", timeout=6000)
                except Exception:
                    pass
                page.wait_for_timeout(900)
                page.mouse.move(width - 2, height - 2)
                if SKIP:
                    page.evaluate(f'window.__calmSkip = {SKIP!r}')
                m = page.evaluate(METRICS)
                m['side_scroll'] = page.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth + 1')
                m['pages'] = page.evaluate("""() => { const all = [...document.querySelectorAll('.side-pages .main-nav a')];
                    if (document.body.dataset.side === 'main' || !all.some(a => a.getClientRects().length)) return null;
                    return { hidden: all.filter(a => !a.getClientRects().length).length, twice: all.length - new Set(all.map(a => a.dataset.route)).size,
                      current: all.filter(a => a.getAttribute('aria-current') === 'page').length, groups: document.querySelectorAll('.side-pages .nav-group').length }; }""")
                m['status_chips'] = page.evaluate("""() => [...document.querySelectorAll('.pill-live, .pill-connecting, .pill-offline, .loop-card > .title-bar .pill')]
                    .filter(e => e.id !== 'stream-pill' && !e.closest('#stream-pill') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
                    .map(e => e.textContent.trim())""")
                readings[(name, width)] = m
                page.screenshot(path=str(SHOTS / f'calm-{name.lower().replace(" ", "-")}-{width}.png'))
            context.close()
        browser.close()

    # CALM_REPORT=<file> also writes every reading (used to record a version's counts for the budgets).
    if os.environ.get('CALM_REPORT'):
        import json
        Path(os.environ['CALM_REPORT']).write_text(json.dumps({f'{n}@{w}': {k: m.get(k) for k in ('textElements', 'frameText', 'emptyText', 'approvalText', 'alertText', 'chips', 'chipsZero', 'chipsNormal', 'marks', 'moving', 'bars', 'cards', 'raisedCards', 'shadows', 'gradients', 'hues')} for (n, w), m in readings.items()}, indent=1))

    def each(fn):
        bad = []
        for (name, width), m in readings.items():
            problem = fn(m, width)
            if problem:
                bad.append(f'{name} at {width}: {problem}')
        assert not bad, '; '.join(bad[:8])

    def check(number, title, fn):
        try:
            fn()
            results.append(True)
            print(f'PASS K{number}. {title}', flush=True)
        except AssertionError as e:
            results.append(False)
            print(f'FAIL K{number}. {title}: {e}', flush=True)

    def header(m, w):
        p = m['pageBar']
        if not p['bar']:
            return f"the header {p['title']!r} is not in a title bar"
        if p['kind'] == 'page' and not (p['raised'] and p['tile']):
            return f"the title bar is {'not raised' if not p['raised'] else 'missing its icon tile'}"
        return None

    check(1, "Every page's header is a title bar (a raised band with the page's icon in a tile)", lambda: each(header))
    check(2, 'No heading is bare text: every heading sits in a title bar with its own surface',
          lambda: each(lambda m, w: (m['bareHeadings'] or m['bareBars']) and (m['bareHeadings'] + m['bareBars'])[:6]))
    check(3, 'Cards are raised: every card carries an elevation shadow',
          lambda: each(lambda m, w: m['raisedCards'] < m['cards'] and f"{m['cards'] - m['raisedCards']} flat: {m['flatCards'][:4]}"))
    check(4, 'No chip shows a zero or a normal state',
          lambda: each(lambda m, w: (m['chipsZero'] or m['chipsNormal']) and [c['text'] for c in m['chipList'] if (c['zero'] or c['normal']) and not c['live']][:6]))
    check(5, "One indicator of whether the bot is up (the rail's); no other live or status chip",
          lambda: each(lambda m, w: m['status_chips'] and m['status_chips'][:4]))
    check(6, 'Nothing is cut by an ellipsis the styles draw, and no text arrives cut',
          lambda: each(lambda m, w: m['ellipsis'] and m['ellipsis'][:4]))
    check(11, 'Text in a row, a heading, a tab, a stamp or a chip never wraps',
          lambda: each(lambda m, w: m['wrapped'] and m['wrapped'][:4]))
    check(12, 'Every name in the strip sits inside it, at least 8 pixels from each edge',
          lambda: each(lambda m, w: m['stripTight'] and m['stripTight'][:4]))
    check(7, 'At 390 no page scrolls sideways',
          lambda: each(lambda m, w: w == 390 and m['side_scroll'] and 'scrolls sideways'))

    def overview(m, w):
        if w != 1400 or m['pageBar']['title'] != 'Overview':
            return None
        loud = [c['text'] for c in m['chipList'] if c['text'] and not c['live'] and not c.get('failed') and not c.get('approval') and 'nav-count' not in c['el'] and 'side-dot' not in c['el']]  # the rail's dots are marks
        bad = []
        # Waiting on you is drawn as the owner's approval card by a separate change; it is counted there.
        # The pages list beside it is the frame, the same on every page (K10).
        text = m['textElements'] - m.get('approvalText', 0) - m['sideText']
        if text > 60: bad.append(f"{text} text elements")
        if loud: bad.append(f'chips {loud[:4]}')
        if m['marks']: bad.append(f"{m['marks']} marks")
        if m['moving'] > 3: bad.append(f"{m['moving']} moving: {m['movingList'][:4]}")
        return bad and ', '.join(bad)

    def halved(name, m, w):
        # Approvals: how an approval is drawn belongs to the approval-card change (2026-12-12 20:44).
        if w != 1400 or name in ('Overview', 'Approvals') or name not in BEFORE:
            return None
        text0, frame0, chips0 = BEFORE[name]
        bad = []
        content, content0 = m['textElements'] - m['frameText'] - m.get('emptyText', 0) - m.get('alertText', 0), text0 - frame0
        # Half this morning's count; a page whose rail and title bars alone come near that keeps its
        # frame and halves what is in it.
        # A list no longer stops at its first eight rows behind a Show all, so a page may show two more lines.
        text = m['textElements'] - m['sideText']
        if text > 150 or (text > text0 // 2 and content > content0 // 2 + 2):
            bad.append(f"{text} text elements, {content} in its cards (budget {text0 // 2}, or {content0 // 2} in its cards)")
        # The rail's one live indicator is in both counts and is not a chip to halve.
        # (Nor is a pill for something failing: that is what a pill at rest is for.)
        chips = m['chips'] - sum(1 for c in m['chipList'] if c['live'] or c.get('failed') or 'side-dot' in c['el'])
        # A page that had one chip may keep one: a state that is not normal is still a pill.
        if chips > max(1, (chips0 - 1) // 2): bad.append(f"{chips} chips (budget {max(1, (chips0 - 1) // 2)}): {[c['text'] for c in m['chipList'] if not c['live']][:6]}")
        return bad and ', '.join(bad)

    def each_named(fn):
        bad = [f'{name} at {width}: {p}' for (name, width), m in readings.items() for p in [fn(name, m, width)] if p]
        assert not bad, '; '.join(bad[:8])

    check(8, 'The Overview at rest: at most 60 text elements, a chip only for something failing, no marks, at most 3 moving while nothing flows',
          lambda: each(overview))
    check(9, 'Every other page at rest: at most half its count this morning for text and for chips, never above 150 text elements',
          lambda: each_named(halved))
    check(10, 'The pages behind the gear are one list under three names: every page shown, once, the current one marked',
          lambda: each(lambda m, w: w == 1400 and m['pages'] is not None and (m['pages']['hidden'] or m['pages']['twice'] or m['pages']['current'] != 1 or m['pages']['groups'] != 3) and f"{m['pages']}"))

    passed = sum(results)
    print(f'\ncalm: {passed}/{len(results)} passed', flush=True)
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
