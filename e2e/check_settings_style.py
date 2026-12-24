"""The Settings page check: the page wears the chat area's look and every setting still works the same.

The owner asked (2026-12-17) for the Settings page to take the design language of the chat pages.
That is a change of looks only, so this check holds the page's behaviour to what it was: every
setting is drawn as a row with its control, a row's words open and shut behind its name, a change
posts the same payload to the same save path, and nothing scrolls sideways on a phone. It also checks
that the page wears the chat area's shared skin (.f-skin, the frame's tokens).

It answers every /console/api/ read with made-up settings (invented values only) and records every
post, so it changes nothing anywhere. It reads the page headless (WebKit when it is installed, as
the owner uses Safari, else Chromium). Run it against a running frontend (as e2e/run.sh does), or
with no argument: it then serves this repo's frontend itself on a free port and stops it after.

  S1  every setting is a row (.setting-row.f-row, data-setting-name) with its control, on its group's tab;
  S2  a row's words sit behind its name at rest, open on a click and shut on a second click;
  S3  a switch, a choice, a number and a text each post {name, value} to /settings, as before;
  S4  the page wears the frame (2026-12-23, on every page): the frame's page level behind it, the header a
      56px row with its mark in a tile, its rows straight on the page, no card (2026-12-23, round 2);
  S5  at 390 the page never scrolls sideways, with a group and a row's words open;
  S6  the side menu and the page share the chat area's colouring (2026-12-17: "dark sidebar nonsidebar same
      coloring"): on Settings the menu's background is the chat side list's and the page's is the chat page's,
      at 1400 and 390, so the two can never drift apart.
"""
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
results = []

SETTINGS = [
    {'group': 'Speaking', 'name': 'CONTEXT_MESSAGES', 'label': 'Context message limit', 'kind': 'number', 'value': 40, 'default': 40, 'min': 0, 'max': 200, 'step': 1, 'source': 'default', 'help': 'How many recent messages each run reads.'},
    {'group': 'Speaking', 'name': 'WATCH_EVENTS', 'label': 'Watch for new events', 'kind': 'bool', 'value': True, 'default': True, 'source': 'default', 'help': 'Poll the feeds for new events.'},
    {'group': 'Speaking', 'name': 'UPDATES_CHANNEL', 'label': 'Where updates arrive', 'kind': 'choice', 'value': 'telegram', 'default': 'telegram', 'choices': ['telegram', 'imessage'], 'source': 'default', 'help': 'The channel that carries results.'},
    {'group': 'Speaking', 'name': 'ROOM_ROLE', 'label': 'Who it is in a room', 'kind': 'text', 'value': 'A helpful assistant.', 'default': 'A helpful assistant.', 'source': 'default', 'help': 'How it presents itself in a group.'},
    {'group': 'Safety', 'name': 'HOLD_OTHERS', 'label': 'Second yes for messages to others', 'kind': 'bool', 'value': False, 'default': True, 'source': 'console', 'help': 'A message to anyone else waits for a second yes.'},
    {'group': 'Memory', 'name': 'DREAM_MODE', 'label': 'What a dream may change', 'kind': 'choice', 'value': 'propose', 'default': 'propose', 'choices': ['auto', 'apply', 'propose'], 'source': 'default', 'help': 'Apply or propose.'},
    {'group': 'Engine', 'name': 'SESSION_HOURS', 'label': 'Hours to keep a session', 'kind': 'number', 'value': 72, 'default': 48, 'min': 0, 'max': 8760, 'step': 1, 'source': 'console', 'help': 'An older session starts fresh.'},
    {'group': 'Engine', 'name': 'GATE_NATIVE_DEFER', 'label': 'Pause on the exact tool call', 'kind': 'bool', 'value': True, 'default': True, 'source': 'default', 'help': 'A run pauses on the call itself.'},
]
HEALTH = {'tunnel': {'connected': True, 'url': 'https://bot.example.com', 'mode': 'configured'}, 'uptime_seconds': 5400,
          'last_restart': time.time() - 5400, 'interrupted_runs': 0, 'recent_errors': []}


def check(number, title, fn):
    try:
        fn()
        results.append(True)
        print(f'PASS S{number}. {title}', flush=True)
    except Exception as e:  # noqa: BLE001
        results.append(False)
        print(f'FAIL S{number}. {title}: {type(e).__name__}: {str(e)[:600]}', flush=True)


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def main():
    own = None
    if len(sys.argv) > 1:
        frontend = sys.argv[1]
    else:
        port = free_port()
        own = subprocess.Popen([sys.executable, str(HERE / 'frontend_server.py'), '127.0.0.1', str(port),
                                f'http://127.0.0.1:{port}/console/api', f'http://127.0.0.1:{port}/console/events'],
                               stdout=subprocess.PIPE, text=True)
        own.stdout.readline()
        frontend = f'http://127.0.0.1:{port}'
    posted = []
    served = [dict(s) for s in SETTINGS]

    def api(route):
        req = route.request
        path = req.url.split('/console/api', 1)[1].split('?', 1)[0]
        if req.method == 'POST':
            body = json.loads(req.post_data or '{}')
            posted.append((path, body))
            for s in served:
                if s['name'] == body.get('name'):
                    s.update(value=body.get('value'), source='console')
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'settings': served}))
        if req.method != 'GET':
            return route.abort()
        data = {'/settings': served, '/health': HEALTH}.get(path)
        if data is None:
            return route.fulfill(status=404, content_type='application/json', body='{"error":"not here"}')
        return route.fulfill(status=200, content_type='application/json', body=json.dumps(data))

    try:
        with sync_playwright() as pw:
            try:
                browser = pw.webkit.launch(headless=True)
            except Exception:
                browser = pw.chromium.launch(headless=True)
            print(f'settings check in {browser.browser_type.name}', flush=True)

            def open_page(width):
                context = browser.new_context(viewport={'width': width, 'height': 900 if width > 500 else 844})
                page = context.new_page()
                page.set_default_timeout(12000)
                page.route('**/console/events**', lambda r: r.abort())
                page.route('**/console/api/**', api)
                page.goto(frontend + '/console/settings')
                expect(page.locator('#settings-list .setting-row')).not_to_have_count(0)
                # each group is a tab (2026-12-23, round 2); the rarely used ones are open in every one of them
                expect(page.locator('#settings [data-page-tab="Speaking"]')).to_have_attribute('aria-pressed', 'true')
                page.evaluate("() => document.querySelectorAll('#settings [data-fold].is-folded [data-fold-toggle]').forEach(b => b.click())")
                page.wait_for_timeout(400)
                return context, page

            def tab(page, name):
                page.locator(f'#settings [data-page-tab="{name}"]').click()
                expect(page.locator(f'#settings-list [data-part="{name}"]')).to_be_visible()

            def s1():
                context, page = open_page(1400)
                kinds = {'bool': 'input[type=checkbox][data-setting-control]', 'number': 'input[type=range][data-setting-control] ~ input[type=number][data-setting-control]',
                         'choice': 'select[data-setting-control]', 'text': 'textarea[data-setting-control]'}
                for s in SETTINGS:
                    row = page.locator(f'#settings-list .setting-row.f-row[data-setting-name="{s["name"]}"]')
                    expect(row).to_have_count(1)
                    expect(row.locator(kinds[s['kind']])).to_have_count(1)
                    expect(row.locator('.setting-label')).to_contain_text(s['label'])
                    group = row.locator('xpath=ancestor::section[contains(@class,"settings-group")][1]').get_attribute('data-part')
                    assert group == s['group'], (s['name'], group)
                    tab(page, group)
                    expect(row).to_be_visible()
                    assert page.locator('#settings-list [data-part].is-on').count() == 1, 'one group on screen at a time'
                context.close()

            def s2():
                context, page = open_page(1400)
                fold = page.locator('#settings-list [data-setting-name="CONTEXT_MESSAGES"] details.f-fold')
                help_ = fold.locator('.setting-help')
                assert fold.evaluate('d => d.open') is False
                expect(help_).not_to_be_visible()
                fold.locator('summary').click()
                page.wait_for_timeout(450)
                expect(help_).to_be_visible()
                assert help_.inner_text().strip() == SETTINGS[0]['help']
                fold.locator('summary').click()
                page.wait_for_timeout(450)
                assert fold.evaluate('d => d.open') is False
                expect(help_).not_to_be_visible()
                context.close()

            def s3():
                posted.clear()
                context, page = open_page(1400)
                row = lambda n: page.locator(f'#settings-list [data-setting-name="{n}"]')
                row('WATCH_EVENTS').locator('.setting-toggle').click()
                row('UPDATES_CHANNEL').locator('select').select_option('imessage')
                tab(page, 'Engine')
                num = row('SESSION_HOURS').locator('input[type=number]')
                num.fill('96')
                tab(page, 'Speaking')
                text = row('ROOM_ROLE').locator('textarea')
                text.fill('A quiet assistant.')
                page.wait_for_timeout(1200)
                got = {b['name']: (p, b) for p, b in posted}
                assert got['WATCH_EVENTS'] == ('/settings', {'name': 'WATCH_EVENTS', 'value': False}), got
                assert got['UPDATES_CHANNEL'] == ('/settings', {'name': 'UPDATES_CHANNEL', 'value': 'imessage'}), got
                assert got['SESSION_HOURS'] == ('/settings', {'name': 'SESSION_HOURS', 'value': 96}), got
                assert got['ROOM_ROLE'] == ('/settings', {'name': 'ROOM_ROLE', 'value': 'A quiet assistant.'}), got
                context.close()

            def s4():
                context, page = open_page(1400)
                look = page.evaluate("""() => {
                  const s = document.querySelector('#settings'), bar = s.querySelector(':scope > .page-bar');
                  const root = getComputedStyle(document.documentElement);
                  const bg = el => getComputedStyle(el).backgroundColor;
                  const probe = v => { const d = document.createElement('div'); d.style.background = root.getPropertyValue(v); document.body.append(d); const c = bg(d); d.remove(); return c; };
                  return { page: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(s.closest('main')), wantPage: probe('--f-page'), barH: bar.getBoundingClientRect().height,
                           tile: getComputedStyle(bar.querySelector('.pb-icon')).width, cards: [...s.querySelectorAll('.card, .panel')].length };
                }""")
                assert look['page'] == look['wantPage'], look
                assert look['cards'] == 0, look
                assert abs(look['barH'] - 56) < 1, look
                assert look['tile'] == '28px', look
                context.close()

            def s5():
                context, page = open_page(390)
                page.locator('#settings-list details.f-fold summary').first.click()
                page.wait_for_timeout(400)
                over = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
                assert over <= 0, over
                context.close()

            def s6():
                for width in (1400, 390):
                    context, page = open_page(width)
                    gear = page.evaluate("() => ({ menu: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(document.querySelector('.side-panel')), page: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(document.querySelector('main')) })")
                    page.goto(frontend + '/console/')
                    page.wait_for_selector('body[data-side="main"] .side')
                    chat = page.evaluate("""() => ({ list: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(document.querySelector('#side-workstreams')),
                                                   head: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(document.querySelector('.side-panel')),
                                                   page: (e => { for (let el = e; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; } return getComputedStyle(document.body, '::before').backgroundColor; })(document.querySelector('main')) })""")
                    assert chat['list'] == chat['head'], (width, chat)
                    if width > 760:
                        assert gear['menu'] == chat['list'], (width, gear, chat)
                    else:
                        # on a phone the chat shell's list slides over the page; the menu is a band on the page level
                        assert gear['menu'] == chat['page'], (width, gear, chat)
                    assert gear['page'] == chat['page'], (width, gear, chat)
                    context.close()

            check(1, "Every setting is a row with its control, on its group's tab", s1)
            check(2, "A row's words sit behind its name, open on a click and shut on a second", s2)
            check(3, 'A switch, a choice, a number and a text post the same payload to /settings', s3)
            check(4, "The page wears the chat area's skin: page level, 56px header, mark tile, no card", s4)
            check(5, 'At 390 nothing scrolls sideways', s5)
            check(6, "The side menu and the page share the chat area's colouring, at 1400 and 390", s6)
            browser.close()
    finally:
        if own:
            own.terminate()
            own.wait()
    passed = sum(results)
    print(f'\nsettings: {passed}/{len(results)} passed', flush=True)
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
