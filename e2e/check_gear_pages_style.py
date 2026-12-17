"""The gear pages check: every page behind the gear wears the chat area's dark colouring.

The owner asked (2026-12-17) for the console's pages to take the chat pages' look ("go with the dark").
That is a change of colours and edges only. This check reads each page behind the gear against the
repo's made-up stub backend (stub/server.py, invented names only), headless (WebKit when it is
installed, else Chromium), at 1400 and 390, and holds:

  G1  per page: the side menu's background is the chat side list's, the page's background is the chat
      page's, and the page's first card is the chat area's card level (the message box's surface);
  G2  per page: no visible element computes a background, text, border or outline colour, or a
      gradient, that is one of the old indigo or violet values this change replaced in the stylesheets
      (OLD below, read from the CSS before the change);
  G3  per page at 390: nothing scrolls sideways;
  G4  Connections, at 1400 and 390: each group heading's left and right edges are its rows' edges (within 1px);
  G5  Overview and Memory at 1400x900, scrolled to the bottom: the side menu is still in the window, full height,
      its status pill and keyboard button at its foot.

It starts its own stub backend and frontend on free ports and stops them after. Every request but
GET, HEAD and OPTIONS is refused, so it changes nothing.
"""
import socket
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OLD = [[4, 6, 12], [7, 11, 24], [4, 7, 20], [5, 8, 20], [5, 9, 24], [7, 10, 22], [9, 12, 22], [9, 13, 29], [11, 15, 26], [11, 15, 36], [11, 16, 34], [11, 16, 36], [12, 17, 33], [12, 18, 40], [12, 18, 41], [16, 22, 46], [17, 23, 41], [17, 26, 58], [18, 25, 55], [18, 26, 58], [19, 26, 55], [19, 26, 57], [20, 27, 58], [21, 28, 59], [21, 28, 64], [21, 29, 66], [22, 30, 64], [23, 30, 52], [23, 31, 70], [23, 32, 66], [23, 32, 69], [24, 32, 73], [24, 32, 74], [25, 33, 75], [26, 33, 55], [26, 33, 80], [26, 35, 80], [27, 35, 80], [27, 36, 72], [27, 36, 80], [28, 36, 64], [28, 37, 80], [28, 38, 82], [29, 37, 82], [29, 39, 82], [29, 39, 86], [30, 40, 83], [33, 43, 92], [34, 42, 67], [34, 43, 90], [34, 44, 94], [35, 45, 94], [35, 46, 96], [36, 48, 100], [38, 48, 100], [39, 48, 106], [39, 49, 92], [40, 50, 98], [40, 50, 101], [42, 53, 112], [43, 54, 103], [52, 64, 106], [52, 64, 122], [54, 64, 95], [54, 66, 122], [58, 70, 128], [72, 84, 143], [75, 85, 127], [91, 71, 224], [91, 101, 146], [91, 141, 239], [94, 104, 148], [95, 74, 216], [102, 112, 140], [106, 115, 153], [108, 118, 160], [109, 88, 240], [110, 90, 240], [111, 121, 163], [116, 128, 173], [120, 132, 190], [124, 134, 176], [125, 104, 242], [125, 135, 176], [126, 105, 246], [126, 166, 244], [134, 115, 246], [135, 144, 181], [138, 119, 250], [139, 149, 176], [140, 149, 189], [142, 124, 246], [143, 124, 255], [149, 132, 251], [150, 160, 215], [152, 161, 199], [156, 139, 255], [160, 143, 255], [160, 146, 255], [163, 171, 207], [165, 150, 255], [171, 157, 255], [174, 159, 255], [183, 192, 234], [184, 192, 214], [188, 195, 224], [201, 208, 226], [201, 208, 238], [232, 236, 246], [237, 240, 251]]
PAGES = [
    ('Overview', '/console/overview'), ('Card view', '/console/overview/decide'), ('Approvals', '/console/approvals?mode=console'),
    ('Runs', '/console/runs'), ('Proactive', '/console/proactive'), ('Goals', '/console/goals?mode=console'),
    ('Inbox', '/console/inbox'), ('Timers', '/console/timers'), ('Memory', '/console/memory'),
    ('Permissions', '/console/permissions'), ('Every permission', '/console/permissions/all'), ('Outbox', '/console/outbox'),
    ('People', '/console/people'), ('Connections', '/console/connections'), ('Bot', '/console/bots'),
    ('Group chats', '/console/groups'), ('Pages', '/console/pages'), ('Settings', '/console/settings'),
]
SCAN = """(old) => {
  const bad = new Set(old.map(c => c.join(',')));
  const hit = [];
  const triples = v => [...String(v).matchAll(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/g)]
    .filter(m => m[4] === undefined || parseFloat(m[4]) > 0).map(m => [m[1], m[2], m[3]].join(','));
  const view = document.querySelector('#main [data-view]:not([hidden])');
  for (const el of [document.querySelector('.topbar'), document.querySelector('main'), ...view.querySelectorAll('*'), ...document.querySelectorAll('.topbar *')]) {
    if (!el || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    for (const prop of ['backgroundColor', 'color', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'backgroundImage', 'fill', 'stroke']) {
      if (prop.startsWith('border') && parseFloat(cs[prop.replace('Color', 'Width')]) === 0) continue;
      if (prop === 'outlineColor' && cs.outlineStyle === 'none') continue;
      for (const t of triples(cs[prop])) if (bad.has(t)) hit.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${prop} rgb(${t})`);
    }
  }
  return [...new Set(hit)].slice(0, 8);
}"""
results = []


def check(name, fn):
    try:
        fn()
        results.append(True)
        print(f'PASS {name}', flush=True)
    except Exception as e:  # noqa: BLE001
        results.append(False)
        print(f'FAIL {name}: {type(e).__name__}: {str(e)[:500]}', flush=True)


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def main():
    api_port, web_port = free_port(), free_port()
    stub = subprocess.Popen([sys.executable, '-u', str(ROOT / 'stub' / 'server.py'), str(api_port)], stdout=subprocess.PIPE, text=True)
    stub.stdout.readline()
    web = subprocess.Popen([sys.executable, str(HERE / 'frontend_server.py'), '127.0.0.1', str(web_port),
                            f'http://127.0.0.1:{api_port}/console/api', f'http://127.0.0.1:{api_port}/console/events'], stdout=subprocess.PIPE, text=True)
    web.stdout.readline()
    base = f'http://127.0.0.1:{web_port}'
    try:
        with sync_playwright() as pw:
            try:
                browser = pw.webkit.launch(headless=True)
            except Exception:
                browser = pw.chromium.launch(headless=True)
            print(f'gear pages check in {browser.browser_type.name}', flush=True)

            def page_at(width, route):
                context = browser.new_context(viewport={'width': width, 'height': 900 if width > 500 else 844})
                context.route('**/*', lambda r: r.continue_() if r.request.method in ('GET', 'HEAD', 'OPTIONS') else r.abort())
                page = context.new_page()
                page.set_default_timeout(12000)
                page.goto(base + route, wait_until='domcontentloaded')
                page.wait_for_timeout(1500)
                return context, page

            want = {}
            for width in (1400, 390):
                context, page = page_at(width, '/console/')
                page.wait_for_selector('body[data-side="main"] .composer-box')
                want[width] = page.evaluate("""() => ({ list: getComputedStyle(document.querySelector('.side'), '::before').backgroundColor,
                    page: getComputedStyle(document.querySelector('main')).backgroundColor,
                    card: getComputedStyle(document.querySelector('.composer-box')).backgroundColor })""")
                context.close()

            for name, route in PAGES:
                for width in (1400, 390):
                    def one(name=name, route=route, width=width):
                        context, page = page_at(width, route)
                        try:
                            got = page.evaluate("""() => { const v = document.querySelector('#main [data-view]:not([hidden])');
                                const card = [...v.querySelectorAll('.card:not(.card-flat), .stat-card, .panel')].find(c => c.getClientRects().length);
                                return { menu: getComputedStyle(document.querySelector('.topbar')).backgroundColor,
                                         page: getComputedStyle(document.querySelector('main')).backgroundColor,
                                         card: card ? getComputedStyle(card).backgroundColor : null,
                                         side: document.documentElement.scrollWidth - document.documentElement.clientWidth }; }""")
                            w = want[width]
                            menu_want = w['list'] if width > 760 else w['page']
                            assert got['menu'] == menu_want, ('menu', got['menu'], menu_want)
                            assert got['page'] == w['page'], ('page', got['page'], w['page'])
                            if got['card'] is not None:
                                assert got['card'] == w['card'], ('card', got['card'], w['card'])
                            old = page.evaluate(SCAN, OLD)
                            assert not old, old
                            if width == 390:
                                assert got['side'] <= 0, ('scrolls sideways', got['side'])
                        finally:
                            context.close()
                    check(f'{name} @ {width}: dark menu, page and cards; no old indigo or violet' + ('; no sideways scroll' if width == 390 else ''), one)
            for width in (1400, 390):
                def aligned(width=width):
                    context, page = page_at(width, '/console/connections')
                    try:
                        page.wait_for_selector('.conn-group-title')
                        groups = page.evaluate("""() => [...document.querySelectorAll('#connections-list .conn-group')].map(g => {
                            const e = el => { const b = el.getBoundingClientRect(); return [b.left, b.right]; };
                            return { head: e(g.querySelector('.conn-group-title')), rows: [...g.querySelectorAll(':scope > .conn-row')].map(e) }; })""")
                        assert groups, 'no groups drawn'
                        for g in groups:
                            assert g['rows'], g
                            for r in g['rows']:
                                assert abs(g['head'][0] - r[0]) <= 1 and abs(g['head'][1] - r[1]) <= 1, (g['head'], r)
                    finally:
                        context.close()
                check(f'Connections @ {width}: each group heading shares its rows\' left and right edges', aligned)

            for route in ('/console/overview', '/console/memory'):
                def scrolled(route=route):
                    context, page = page_at(1400, route)
                    try:
                        page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
                        page.wait_for_timeout(300)
                        m = page.evaluate("""() => { const r = s => document.querySelector(s).getBoundingClientRect();
                            return { y: scrollY, menu: [r('.topbar').top, r('.topbar').bottom], live: r('#stream-pill').bottom, key: r('.key-button').bottom, vh: innerHeight }; }""")
                        assert m['y'] > 0, ('page did not scroll', m)
                        assert m['menu'][0] <= 8.5 and m['menu'][1] >= m['vh'] - 8.5, ('menu not full height', m)
                        assert m['vh'] - 60 <= m['live'] <= m['vh'] and m['vh'] - 60 <= m['key'] <= m['vh'], ('foot controls not at the foot', m)
                    finally:
                        context.close()
                check(f'{route} scrolled to the bottom @ 1400x900: the side menu stays, full height, its foot in view', scrolled)
            browser.close()
    finally:
        for proc in (web, stub):
            proc.terminate()
            proc.wait()
    passed = sum(results)
    print(f'\ngear pages: {passed}/{len(results)} passed', flush=True)
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
