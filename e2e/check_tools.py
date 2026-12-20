"""The Tools section check: the Settings page shows every tool's class and the permission that applies, and every
change to them saves at once and can be put back.

The owner (2026-12-19): "We need to have a definitive categorization of reads / writes / hard writes", "that needs
to be configurable in settings", "permissions for these also need to be configurable in settings".

It starts the repo's stub API (stub/server.py: about 3,000 made-up tools on about 50 made-up connections) and this
checkout's frontend on free ports, reads the page headless (WebKit when it is installed, else Chromium) and stops
both after. Everything it changes is in the stub's memory. TOOLS_SHOTS=<folder> also saves the pictures.

  T1  the section is inside Settings: the three classes, each with the permission that applies; read is fixed,
      write and hard write each have their choices; at rest every connection is folded and no tool row is drawn;
  T2  time to the first row: the class rows within 1.5 s of opening the page, the connections within 300 ms of
      opening the list, a connection's tools within 300 ms of opening it (the numbers are printed);
  T3  a class's permission changes at once (the stub holds it), the row shows it was saved, and it changes back;
  T4  a tool's class changes from the control on its row, the row shows it was saved, and it changes back;
      clicking an unconfirmed class confirms it;
  T5  a save that fails says so on its row and puts the control back;
  T6  unclassified and unconfirmed: the counts at rest lead to just those tools, each with its class control;
  T7  a search narrows the list to the tools whose names hold the words, and a class narrows it further;
  T8  a tool opens to what it does, its class, who set it and when, why its permission applies and its raw name;
      its own permission and one of its rules' own permission set and clear; its changes open;
  T9  Tool changes opens to the changes, the ones just made first; a change to one tool is named by the tool's own
      name with its connection's logo (the Tools list's mark) and name, a class's permission by its colour key;
  T10 no raw tool name anywhere at rest, nothing cut with an ellipsis, and at 390 nothing scrolls sideways;
  T11 the Permissions page's Always allowed rows for a tool open that tool here, and taking one back clears it.
"""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SHOTS = os.environ.get('TOOLS_SHOTS', '')
results = []


def check(number, title, fn):
    try:
        fn()
        results.append(True)
        print(f'PASS T{number}. {title}', flush=True)
    except Exception as e:  # noqa: BLE001
        results.append(False)
        print(f'FAIL T{number}. {title}: {type(e).__name__}: {str(e)[:700]}', flush=True)


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def main():
    sport, fport = free_port(), free_port()
    stub = subprocess.Popen([sys.executable, '-u', str(ROOT / 'stub' / 'server.py'), str(sport)], stdout=subprocess.PIPE, text=True,
                            env={**os.environ, 'STUB_TOOLS_DELAY': os.environ.get('STUB_TOOLS_DELAY', '0.15')})
    stub.stdout.readline()
    api = f'http://127.0.0.1:{sport}/console/api'
    front = subprocess.Popen([sys.executable, str(HERE / 'frontend_server.py'), '127.0.0.1', str(fport), api,
                              f'http://127.0.0.1:{sport}/console/events'], stdout=subprocess.PIPE, text=True)
    front.stdout.readline()
    base = f'http://127.0.0.1:{fport}'
    timings = {}

    def table():
        return json.loads(urllib.request.urlopen(f'{api}/tools', timeout=20).read())

    def tool_row(name):
        return next(t for t in table()['tools'] if t['tool'] == name)

    def shot(page, name, full=False):
        if SHOTS:
            Path(SHOTS).mkdir(parents=True, exist_ok=True)
            page.wait_for_timeout(450)
            page.screenshot(path=str(Path(SHOTS) / f'{name}.png'), full_page=full)

    try:
        with sync_playwright() as pw:
            try:
                browser = pw.webkit.launch(headless=True)
            except Exception:
                browser = pw.chromium.launch(headless=True)
            print(f'tools check in {browser.browser_type.name}', flush=True)

            def open_page(width=1440, path='/console/settings'):
                context = browser.new_context(viewport={'width': width, 'height': 900 if width > 500 else 844})
                page = context.new_page()
                page.set_default_timeout(15000)
                page.add_init_script("""(() => { const t0 = performance.now(); window.__tc = {};
                  new MutationObserver(() => { for (const [k, s] of [['classes', '.tc-crow'], ['conns', '.tc-conn'], ['tools', '.tc-trow']])
                    if (!window.__tc[k] && document.querySelector(s)) window.__tc[k] = performance.now(); })
                  .observe(document, { childList: true, subtree: true }); })();""")
                page.goto(base + path)
                return context, page

            def open_list(page):
                page.locator('#tool-list > .title-bar').click()
                expect(page.locator('#tool-list .tc-conn').first).to_be_visible()

            def open_group(page, key):
                g = page.locator(f'[data-tc-group="{key}"]')
                g.locator('> .tc-conn').click()
                expect(g.locator('.tc-trow').first).to_be_visible()
                return g

            # ---------------------------------------------------------------------------------------------
            context, page = open_page()
            expect(page.locator('#tool-classes .tc-crow').first).to_be_visible()

            def t1():
                assert page.locator('#settings #tools-host #tool-classes').count() == 1
                rows = page.locator('#tool-classes .tc-crow:not(.tc-look)')
                expect(rows).to_have_count(3)
                read = page.locator('#tool-classes [data-tc-key="class:read"] [data-perm]')
                assert read.count() == 1 and read.first.is_disabled(), 'read is fixed'
                assert [b.get_attribute('data-perm') for b in page.locator('#tool-classes [data-tc-key="class:write"] [data-perm]').all()] == ['allow', 'ask', 'never']
                assert [b.get_attribute('data-perm') for b in page.locator('#tool-classes [data-tc-key="class:hard_write"] [data-perm]').all()] == ['ask', 'always_allow', 'never']
                on = page.locator('#tool-classes [data-tc-key="class:hard_write"] [aria-checked="true"]').get_attribute('data-perm')
                assert on == table()['classes']['hard_write']['permission']
                assert page.locator('#tool-list').evaluate('e => e.classList.contains("is-folded")')
                assert page.locator('.tc-trow').count() == 0 and page.locator('.tc-conn').count() == 0, 'nothing of the list drawn at rest'
                shot(page, 'settings-tools-at-rest-1440')
            check(1, 'In Settings: the three classes with their permissions, read fixed, the list folded and not drawn at rest', t1)

            def t2():
                first = page.evaluate('() => window.__tc.classes')
                t0 = page.evaluate('() => performance.now()')
                open_list(page)
                conns = page.evaluate('() => window.__tc.conns') - t0
                g = page.locator('[data-tc-group="acme-aws"]')
                t1_ = page.evaluate('() => performance.now()')
                g.locator('> .tc-conn').click()
                expect(g.locator('.tc-trow').first).to_be_visible()
                tools = page.evaluate('() => window.__tc.tools') - t1_
                n = len(table()['tools'])
                timings.update(first_row_ms=round(first), list_open_ms=round(conns), connection_open_ms=round(tools), tools=n,
                               aws_rows=g.locator('.tc-trow').count())
                print('   timings:', json.dumps(timings), flush=True)
                assert n >= 2500, n
                assert first < 1500 and conns < 300 and tools < 300, timings
                g.locator('> .tc-conn').click()
                page.locator('#tool-list > .title-bar').click()
            check(2, 'Time to first row with the full stub table', t2)

            def t3():
                row = page.locator('#tool-classes [data-tc-key="class:hard_write"]')
                shot(page, 'class-permission-before-change')
                row.locator('[data-perm="always_allow"]').click()
                expect(row.locator('.tc-state.is-saved')).to_be_visible()
                shot(page, 'class-permission-after-change')
                assert table()['classes']['hard_write']['permission'] == 'always_allow'
                expect(row.locator('[data-perm="always_allow"]')).to_have_attribute('aria-checked', 'true')
                row.locator('[data-perm="ask"]').click()
                expect(row.locator('[data-perm="ask"]')).to_have_attribute('aria-checked', 'true')
                page.wait_for_timeout(600)
                assert table()['classes']['hard_write']['permission'] == 'ask'
            check(3, 'A class permission changes at once, shows saved, and changes back', t3)

            def t4():
                open_list(page)
                g = open_group(page, 'acme-github')
                rows = [t for t in table()['tools'] if t['server'] == 'acme-github' and t['class'] == 'write' and t['sure'] and not t['unclassified'] and not t['rules']]
                name = rows[0]['tool']
                tr = g.locator(f'[data-tc-tool="{name}"]')
                tr.locator('[data-tc-class="hard_write"]').click()
                expect(tr.locator('.tc-state.is-saved')).to_be_visible()
                got = tool_row(name)
                assert got['class'] == 'hard_write' and got['permission'] == 'ask', got
                tr = g.locator(f'[data-tc-tool="{name}"]')
                tr.locator('[data-tc-class="write"]').click()
                expect(tr.locator('[data-tc-class="write"]')).to_have_attribute('aria-checked', 'true')
                page.wait_for_timeout(500)
                assert tool_row(name)['class'] == 'write'
                unsure = next(t for t in table()['tools'] if t['server'] == 'acme-github' and not t['sure'] and not t['unclassified'] and not t['rules'])
                ur = g.locator(f'[data-tc-tool="{unsure["tool"]}"]')
                assert 'is-unsure' in ur.locator(f'[data-tc-class="{unsure["class"]}"]').get_attribute('class')
                ur.locator(f'[data-tc-class="{unsure["class"]}"]').click()
                expect(ur.locator('.tc-state.is-saved')).to_be_visible()
                assert tool_row(unsure['tool'])['sure'] is True
                assert 'is-unsure' not in g.locator(f'[data-tc-tool="{unsure["tool"]}"] [data-tc-class="{unsure["class"]}"]').get_attribute('class')
                g.locator('> .tc-conn').click()
            check(4, "A tool's class changes from its row, shows saved, changes back; an unconfirmed class confirms on a click", t4)

            def t5():
                g = open_group(page, 'acme-stripe')
                name = next(t['tool'] for t in table()['tools'] if t['server'] == 'acme-stripe' and t['class'] == 'read' and not t['rules'] and not t['unclassified'])
                page.route('**/console/api/tools/class', lambda r: r.fulfill(status=400, content_type='application/json', body='{"error":"the table is busy"}'))
                tr = g.locator(f'[data-tc-tool="{name}"]')
                tr.locator('[data-tc-class="write"]').click()
                expect(tr.locator('.tc-err')).to_contain_text('the table is busy')
                expect(tr.locator('.tc-state.is-error')).to_be_visible()
                expect(tr.locator('[data-tc-class="read"]')).to_have_attribute('aria-checked', 'true')
                expect(tr.locator('[data-tc-class="write"]')).to_have_attribute('aria-checked', 'false')
                shot(page, 'failed-save-on-its-row')
                page.unroute('**/console/api/tools/class')
                assert tool_row(name)['class'] == 'read'
                tr.locator('[data-tc-class="hard_write"]').click()
                expect(tr.locator('.tc-state.is-saved')).to_be_visible()
                expect(tr.locator('.tc-err')).to_be_empty()
                tr.locator('[data-tc-class="read"]').click()
                expect(tr.locator('[data-tc-class="read"]')).to_have_attribute('aria-checked', 'true')
                page.wait_for_timeout(500)
                g.locator('> .tc-conn').click()
            check(5, 'A failed save says so on its row and puts the control back', t5)

            def t6():
                page.locator('#tool-list > .title-bar').click()
                page.wait_for_timeout(350)
                data = table()['tools']
                unc = [t for t in data if t['unclassified']]
                page.locator('[data-tc-look="unclassified"]').click()
                rows = page.locator('#tool-list .tc-trow')
                expect(rows).to_have_count(len(unc))
                assert page.locator('#tool-list .tc-trow [data-tc-class][aria-checked="true"]').count() == 0, 'no class is set on an unclassified tool'
                assert page.locator('#tool-list .tc-trow .tc-class').count() == len(unc)
                page.evaluate("() => document.querySelector('#tool-list').scrollIntoView()")
                shot(page, 'unclassified-tools-only')
                name = unc[0]['tool']
                page.locator(f'[data-tc-tool="{name}"] [data-tc-class="write"]').click()
                expect(page.locator(f'[data-tc-tool="{name}"] .tc-state.is-saved')).to_be_visible()
                assert tool_row(name)['unclassified'] is False
                page.locator(f'[data-tc-tool="{name}"]').locator('.tc-trow .tc-name').click()
                page.locator(f'[data-tc-tool="{name}"] [data-tc-unclassify]').click()
                expect(page.locator(f'[data-tc-tool="{name}"] .tc-state.is-saved')).to_be_visible()
                assert tool_row(name)['unclassified'] is True
                page.locator(f'[data-tc-tool="{name}"] .tc-trow .tc-name').click()
                page.locator('#tool-classes').scroll_into_view_if_needed()
                page.locator('[data-tc-look="unconfirmed"]').click()
                n = sum(1 for t in table()['tools'] if not t['sure'] and not t['unclassified'])
                assert page.locator('#tool-list [data-tc-only="unconfirmed"]').get_attribute('aria-pressed') == 'true'
                counts = sum(int(v.inner_text().replace(',', '')) for v in page.locator('#tool-list .tc-conn .tc-val').all())
                assert counts == n, (counts, n)
                g = page.locator('#tool-list .tc-group').first
                g.locator('> .tc-conn').click()
                page.wait_for_timeout(400)
                assert g.locator('.tc-trow').count() == g.locator('.tc-trow .tc-class .is-unsure').count() > 0
                page.evaluate("() => document.querySelector('#tool-list').scrollIntoView()")
                shot(page, 'unconfirmed-tools-only')
                page.locator('#tool-list [data-tc-only="unconfirmed"]').click()
            check(6, 'Unclassified and unconfirmed at rest lead to just those tools, each with its class control', t6)

            def t7():
                q = page.locator('#tool-list [data-tc-q]')
                q.fill('refund')
                page.wait_for_timeout(400)
                want = [t for t in table()['tools'] if 'refund' in (t['name'] + ' ' + t['purpose']).lower()]
                rows = page.locator('#tool-list .tc-trow')
                expect(rows).to_have_count(len(want))
                assert all('refund' in r.inner_text().lower() for r in rows.locator('.tc-name').all())
                page.evaluate("() => document.querySelector('#tool-list').scrollIntoView()")
                shot(page, 'search-for-refund')
                page.locator('#tool-list [data-tc-cls="hard_write"]').click()
                page.wait_for_timeout(200)
                hard = [t for t in want if t['class'] == 'hard_write' and not t['unclassified']]
                expect(rows).to_have_count(len(hard))
                page.locator('#tool-list [data-tc-cls=""]').click()
                q.fill('')
                page.wait_for_timeout(300)
            check(7, 'A search narrows the list by name, a class narrows it further', t7)

            def t8():
                t = next(x for x in table()['tools'] if x['server'] == 'acme-google' and x['rules'])
                g = open_group(page, 'acme-google')
                box = g.locator(f'[data-tc-tool="{t["tool"]}"]')
                box.locator('.tc-trow .tc-name').click()
                d = box.locator('.tc-detail')
                expect(d).to_be_visible()
                page.wait_for_timeout(450)  # it eases open
                text = d.inner_text()
                for part in (t['purpose'], 'Seed', t['tool'], t['permission_why']):
                    assert part in text, (part, text[:400])
                rules = d.locator('.tc-rule')
                assert rules.count() == len(t['rules'])
                page.evaluate("sel => document.querySelector(sel).scrollIntoView({block: 'center'})", f'[data-tc-tool="{t["tool"]}"]')
                shot(page, 'one-tool-opened')
                own = d.locator('> .tc-orow [data-tc-override][data-perm="never"]')
                own.click()
                expect(d.locator('> .tc-orow .tc-state.is-saved')).to_be_visible()
                assert tool_row(t['tool'])['override'] == 'never'
                d = box.locator('.tc-detail')
                d.locator('> .tc-orow [data-tc-override][data-perm=""]').click()
                page.wait_for_timeout(600)
                assert tool_row(t['tool'])['override'] is None
                rule = box.locator('.tc-detail .tc-rule').first
                rid = rule.get_attribute('data-tc-rule-row')
                rule.locator('.tc-orow [data-perm="ask"]').click()
                expect(box.locator('.tc-detail .tc-rule').first.locator('.tc-state.is-saved')).to_be_visible()
                assert next(r for r in tool_row(t['tool'])['rules'] if r['id'] == rid)['override'] == 'ask'
                box.locator('.tc-detail .tc-rule').first.locator('.tc-orow [data-perm=""]').click()
                page.wait_for_timeout(600)
                assert next(r for r in tool_row(t['tool'])['rules'] if r['id'] == rid)['override'] is None
                box.locator('[data-tc-history]').click()
                expect(box.locator('.tc-hist .tc-chrow').first).to_be_visible()
                log = json.loads(urllib.request.urlopen(f'{api}/tools/changes?limit=1000', timeout=20).read())['changes']
                mine = [c for c in log if c.get('tool') == t['tool']]
                assert len(mine) >= 4 and box.locator('.tc-hist .tc-chrow').count() == len(mine), (len(mine), box.locator('.tc-hist .tc-chrow').count())
                box.locator('.tc-trow .tc-name').click()
                g.locator('> .tc-conn').click()
            check(8, "A tool opens to what it does, who set it, why; its own permission and a rule's set and clear; its changes open", t8)

            def t9():
                page.locator('#tool-changes > .title-bar').click()
                rows = page.locator('#tool-changes .tc-chrow')
                expect(rows.first).to_be_visible()
                assert rows.count() >= 10
                assert 'mcp__' not in page.locator('#tool-changes').inner_text()
                page.wait_for_timeout(500)  # it eases open
                log = json.loads(urllib.request.urlopen(f'{api}/tools/changes?limit=200', timeout=20).read())['changes']
                assert rows.count() == len(log)
                for i, c in enumerate(log[:40]):
                    row = rows.nth(i)
                    if c['what'] == 'permission':
                        assert row.locator('.tc-mark .tc-key').count() == 1, 'a class permission is marked by its colour key'
                        assert row.locator('.tc-chwhat').text_content() == c['target'], (row.text_content(), c)
                        continue
                    assert row.locator('.tc-chwhat').text_content().startswith(c['target']), (row.text_content(), c)
                    if c['server'] not in ('host', 'inkbox'):
                        assert row.locator('.tc-chconn').text_content().lower() == (c['connection'] or 'Claude Code').lower(), (row.text_content(), c)
                    logo = row.locator('.tc-mark img')
                    if logo.count():
                        assert logo.evaluate('i => i.complete && i.naturalWidth > 0'), c
                    want = {'acme-google', 'acme-github', 'acme-aws', 'studio-vercel', 'harbor-salesforce', 'acme-stripe'}
                    if c['server'] in want:
                        assert logo.count() == 1, f"{c['server']} has a logo"
                    # the mark is the same one the Tools list gives that connection
                    head = page.locator(f'[data-tc-group="{c["server"] or "(built-in)"}"] > .tc-conn .tc-mark img')
                    if head.count() and logo.count():
                        assert head.get_attribute('src') == logo.get_attribute('src'), c
                page.evaluate("() => document.querySelector('#tool-changes').scrollIntoView()")
                shot(page, 'tool-changes-opened')
                page.locator('#tool-changes > .title-bar').click()
            check(9, 'Tool changes opens to the changes, the latest first, by name', t9)
            context.close()

            def t10():
                for width in (1440, 390):
                    ctx, p = open_page(width)
                    expect(p.locator('#tool-classes .tc-crow').first).to_be_visible()
                    p.wait_for_timeout(300)
                    text = p.locator('#tools-host').inner_text()
                    assert 'mcp__' not in text and '__' not in text, 'a raw tool name at rest'
                    cut = p.evaluate("""() => [...document.querySelectorAll('#tools-host *')].filter(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth).length""")
                    assert cut == 0, f'{cut} cut'
                    if width == 390:
                        shot(p, 'settings-tools-at-rest-390', full=True)
                        p.locator('#tool-list > .title-bar').click()
                        g = p.locator('[data-tc-group="acme-google"]')
                        g.locator('> .tc-conn').click()
                        p.wait_for_timeout(400)
                        g.locator('.tc-trow .tc-name').first.click()
                        p.wait_for_timeout(400)
                        side = p.evaluate('() => document.documentElement.scrollWidth - document.documentElement.clientWidth')
                        assert side <= 0, f'scrolls sideways by {side}px'
                        p.evaluate("() => window.scrollTo(0, document.querySelector('[data-tc-group=acme-google]').getBoundingClientRect().top + scrollY - 180)")
                        shot(p, 'one-connection-opened-390')
                    else:
                        open_list(p)
                        open_group(p, 'acme-google')
                        p.evaluate("() => document.querySelector('[data-tc-group=acme-google]').scrollIntoView()")
                        p.evaluate("() => window.scrollBy(0, -56)")
                        shot(p, 'one-connection-opened-1440')
                    ctx.close()
            check(10, 'No raw tool name at rest, nothing cut, and nothing scrolls sideways at 390', t10)

            def t11():
                rules = json.loads(urllib.request.urlopen(f'{api}/always-rules', timeout=20).read())['rules']
                r = next(x for x in rules if str(x['id']).startswith('tool:') and not x.get('rule'))
                ctx, p = open_page(1440, '/console/permissions')
                p.wait_for_timeout(800)
                p.evaluate("() => document.querySelectorAll('#permissions [data-fold].is-folded [data-fold-toggle]').forEach(b => b.click())")
                row = p.locator(f'#always-rules [data-always-id="{r["id"]}"]')
                expect(row).to_be_visible()
                row.locator('a.row-title').click()
                p.wait_for_url('**/console/settings?tool=*')
                box = p.locator(f'[data-tc-tool="{r["tool"]}"]')
                expect(box.locator('.tc-detail')).to_be_visible()
                expect(box.locator('> .tc-trow .tc-val')).to_have_class('tc-val is-own')
                p.go_back()
                p.wait_for_timeout(800)
                p.evaluate("() => document.querySelectorAll('#permissions [data-fold].is-folded [data-fold-toggle]').forEach(b => b.click())")
                p.locator(f'#always-rules [data-always-id="{r["id"]}"] [data-always-remove]').click()
                expect(p.locator(f'#always-rules [data-always-id="{r["id"]}"]')).to_have_count(0)
                assert tool_row(r['tool'])['override'] is None
                ctx.close()
            check(11, "Permissions' Always allowed rows for a tool open it here, and taking one back clears its own permission", t11)
            browser.close()
    finally:
        for proc in (front, stub):
            proc.terminate()
            proc.wait(timeout=10)
    passed = sum(results)
    print(f'\ntools: {passed}/{len(results)} passed', flush=True)
    if timings:
        print('timings: ' + json.dumps(timings), flush=True)
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
