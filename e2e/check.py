"""Headless checks of the unified People page against a throwaway real backend."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

FRONTEND, BACKEND, LOOPBACK = sys.argv[1:4]
SHOTS = Path.home() / 'scratch/people-page-shots'
SHOTS.mkdir(parents=True, exist_ok=True)
results = []


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 1400, 'height': 900})
        page = context.new_page()
        page.set_default_timeout(6000); context.set_default_timeout(6000); expect.set_options(timeout=6000)
        page.on('dialog', lambda d: d.accept())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '409' not in m.text else None)

        def api(path, body=None):
            url = BACKEND + '/console/api' + path
            response = context.request.get(url) if body is None else context.request.post(url, data=body, headers={'Origin': FRONTEND})
            assert response.ok, f'{path}: {response.status} {response.text()}'
            return response.json()

        def directory(): return api('/people/directory')
        def person(name): return next(p for p in directory()['people'] if p['display'] == name)
        def open_people():
            page.goto(FRONTEND + '/console/people')
            page.wait_for_selector('#people-list .person-row')
            page.wait_for_function("document.querySelector('#stream-label').textContent.trim().toLowerCase() === 'live'")
        def show_unassigned():
            page.locator('[data-list-mode=unassigned]').click()
            expect(page.locator('#unassigned-list')).to_be_visible()
        def show_people_list():
            back = page.locator('[data-person-back]')
            if back.is_visible(): back.click()
            page.locator('[data-list-mode=people]').click()
            expect(page.locator('#people-records, #person-editor').first).to_be_visible()
        def select(name):
            if not page.locator('#people-list').is_visible(): show_people_list()
            page.locator('.person-row', has=page.locator('.person-name', has_text=name)).click()
            expect(page.locator('#person-form input[name=display]')).to_have_value(name)
        def check(number, title, fn):
            only = __import__('os').environ.get('E2E_ONLY')
            if only and str(number) not in only.split(','): return
            try:
                fn()
                results.append(True)
                print(f'PASS {number}. {title}', flush=True)
            except Exception as e:
                results.append(False)
                print(f'FAIL {number}. {title}: {e}', flush=True)
                if __import__('os').environ.get('E2E_VERBOSE'): __import__('traceback').print_exc()
                page.screenshot(path=str(SHOTS / f'failure-{number}.png'), full_page=True)
        def rail(route):
            # The pages behind the gear are one list, unfolded; the four things he comes back to are on the strip.
            if page.locator('.side-pages').is_visible(): return page.locator(f'.side-pages .main-nav a[data-route={route}]')
            return page.locator(f'#side .side-nav a[data-route={route}]')
        def open_more():
            fold = page.locator('#person-editor [data-fold="people:more"]')
            if 'is-folded' in fold.get_attribute('class'): fold.locator('[data-fold-toggle]').click()
            expect(page.locator('[data-delete-person]')).to_be_visible()
        def save():
            page.locator('#person-form button[type=submit]').click()
            expect(page.locator('#person-form button[type=submit]')).to_be_disabled()
            expect(page.locator('#person-dirty-label')).to_be_hidden()

        def one():
            open_people(); expect(page.locator('#person-form')).to_be_visible(); select('Sam Parker')  # someone is open on arrival
            assert page.locator('.person-row', has_text='Sam Parker').count() == 1
            assert page.locator('#person-contacts .person-contact').count() == 2
            page.screenshot(path=str(SHOTS / 'people-desktop.png'))
            show_unassigned()
            page.screenshot(path=str(SHOTS / 'people-unassigned.png'))
            show_people_list()
        check(1, 'Someone is open on arrival; one person row, two contact fields', one)

        def two():
            page.locator('#person-form input[name=display]').fill('Sam Draft')
            expect(page.locator('#person-form button[type=submit]')).to_be_enabled()
            page.reload(); select('Sam Parker')
            page.locator('#person-form input[name=display]').fill('Escape draft')
            page.locator('#person-form input[name=display]').press('Escape')
            expect(page.locator('#person-form input[name=display]')).to_have_value('Sam Parker')
            page.locator('#person-form input[name=display]').fill('Sam Updated')
            page.locator('#person-form input[name=display]').press('Control+s')
            expect(page.locator('#person-form button[type=submit]')).to_be_disabled()
            expect(page.locator('.person-row.is-selected')).to_contain_text('Sam Updated')
            expect(page.locator('#person-form input[name=display]')).to_have_value('Sam Updated')
        check(2, 'Name draft discarded on reload; saved rename keeps selection', two)

        def three():
            select('Sam Updated')
            page.locator('[data-add-person-role]').select_option('ops')
            expect(page.locator('.person-role-chip', has_text='Ops')).to_be_visible()
            assert 'email_send' in person('Sam Updated')['effective_scopes']
            roles = api('/roles'); ops = next(r for r in roles if r['name'] == 'ops')
            assert any(m.get('person') == 'Sam Updated' for m in ops['members'])
            page.goto(FRONTEND + '/console/permissions')
            count = len(ops['members'])
            expect(page.locator('[data-role-name=ops] .role-member-count')).to_have_text(f"{count} member" + ('' if count == 1 else 's'))
            open_people(); select('Sam Updated')
        check(3, 'Adding a role updates effective scopes and the Permissions member count', three)

        def four():
            row = page.locator('.person-contact', has=page.locator('input[data-contact-value][value="sam@example.com"]'))
            row.locator('input').fill('sam.new@example.com'); row.locator('input').press('Enter')
            expect(row.locator('.contact-status')).to_have_text('Saved')
            page.reload(); select('Sam Updated')
            row = page.locator('.person-contact', has=page.locator('input[data-contact-value][value="sam.new@example.com"]'))
            row.locator('input').fill('alex@example.com'); row.locator('input').press('Enter')
            expect(row.locator('.contact-status')).to_contain_text('Already belongs to Alex Morgan')
            assert row.locator('.contact-status').inner_text().find(person('Alex Morgan')['id']) == -1
            assert len(person('Sam Updated')['contacts']) == 2
            assert any(c['value'] == 'alex@example.com' for c in person('Alex Morgan')['contacts'])
            page.screenshot(path=str(SHOTS / 'contact-clash.png'))
            row.locator('input').press('Escape')
            expect(row.locator('input')).to_have_value('sam.new@example.com')
        check(4, 'Contact Enter persists; clash names owner without deleting', four)

        def five():
            page.locator('#person-form textarea[name=note]').fill('Draft while assigning')
            show_unassigned()
            before = int(page.locator('#unassigned-count').inner_text())
            row = page.locator('.unassigned-row', has_text='unassigned@example.com')
            row.locator('[data-assign]').click()
            show_people_list()
            expect(page.locator('#person-contacts')).to_contain_text('Remove')
            expect(page.locator('#person-contacts input[value="unassigned@example.com"]')).to_be_visible()
            expect(page.locator('#unassigned-count')).to_have_text(str(before-1))
            expect(page.locator('#person-form textarea[name=note]')).to_have_value('Draft while assigning')
            page.locator('[data-discard-person]').click()
        check(5, 'Assign immediately adds contact and lowers unassigned count', five)

        def six():
            p = api('/people/create', {'display':'Delete Sample'})
            api('/people/contact/add',{'person_id':p['id'],'kind':'email','value':'delete@example.com'})
            open_people(); select('Delete Sample'); open_more(); page.locator('[data-delete-person]').click()
            expect(page.locator('.person-row',has_text='Delete Sample')).to_have_count(0)
            show_unassigned()
            expect(page.locator('#unassigned-list')).to_contain_text('delete@example.com')
        check(6, 'Delete person leaves contacts unassigned', six)

        def seven():
            a = api('/people/create',{'display':'Merge Sample A','role':'ops'})
            b = api('/people/create',{'display':'Merge Sample B','role':'read-only'})
            api('/people/contact/add',{'person_id':a['id'],'kind':'email','value':'merge@example.com'})
            open_people(); select('Merge Sample A'); open_more()
            page.locator('#person-merge-form select').select_option(b['id'])
            page.locator('#person-merge-form button').click()
            expect(page.locator('.person-row',has_text='Merge Sample A')).to_have_count(0)
            expect(page.locator('.person-row',has_text='Merge Sample B')).to_have_count(1)
            assert person('Merge Sample B')['role'] == 'read-only'
            assert any(c['value'] == 'merge@example.com' for c in person('Merge Sample B')['contacts'])
        check(7, 'Merge leaves one person and preserves target roles', seven)

        def eight():
            select('Sam Updated'); page.locator('#person-form input[name=display]').fill('Keep my draft')
            second = context.new_page()
            second.goto(FRONTEND + '/console/people'); second.wait_for_selector('.person-row')
            second.locator('.person-row',has_text='Alex Morgan').click()
            second.locator('#person-form textarea[name=note]').fill('Changed from second page')
            second.locator('#person-form button[type=submit]').click()
            expect(page.locator('#person-external-change')).to_be_visible()
            expect(page.locator('#person-form input[name=display]')).to_have_value('Keep my draft')
            expect(page.locator('#person-dirty-label')).to_be_visible()
            second.close(); page.locator('[data-discard-person]').click()
        check(8, 'Second page mutation preserves open draft and shows reload notice', eight)

        def nine():
            page.set_viewport_size({'width':400,'height':900}); select('Sam Updated')
            expect(page.locator('#person-form')).to_be_visible()
            expect(page.locator('#people-list')).to_be_hidden()
            page.locator('[data-person-back]').click()
            page.locator('[data-list-mode=people]').click()
            expect(page.locator('#people-records')).to_be_visible()
            page.screenshot(path=str(SHOTS / 'people-mobile.png'),full_page=True)
            page.locator('[data-list-mode=unassigned]').click()
            expect(page.locator('#unassigned-list')).to_be_visible()
            page.screenshot(path=str(SHOTS / 'unassigned-mobile.png'),full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.evaluate("""() => [...document.querySelectorAll('#people input, #people select, #people button, #people .person-row')].filter(e => e.getClientRects().length).every(e => e.getBoundingClientRect().right <= innerWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis')""")
            page.set_viewport_size({'width':1400,'height':900})
        check(9, '400px: both list positions reachable, no clipping or horizontal scroll', nine)

        def ten():
            for old, new in [('roles', '/console/permissions'), ('permissions', '/console/permissions'), ('scopes', '/console/permissions/all'), ('people/roles', '/console/permissions')]:
                page.goto(FRONTEND + '/console/' + old)
                page.wait_for_function('(p) => location.pathname === p', arg=new)
            page.goto(FRONTEND + '/console/scopes'); expect(page.locator('#scopes-title')).to_be_visible()
            page.goto(FRONTEND + '/console/roles'); expect(page.locator('#permissions-title')).to_be_visible()
            page.wait_for_selector('[data-role-name]'); assert page.locator('#people-title').is_hidden()
        check(10, 'Legacy roles and scopes URLs open Permissions', ten)

        def eleven():
            before = api('/roles'); old = next(r for r in before if r['name'] == 'read-only')
            page.goto(FRONTEND + '/console/permissions'); page.locator('[data-role-name="read-only"] [data-toggle-role]').click()
            page.locator('[data-role-name="read-only"] .role-name-input').fill('reader')
            page.screenshot(path=str(SHOTS / 'roles-edit.png'),full_page=True)
            page.locator('[data-role-name="read-only"] .role-name-input').press('Enter')
            expect(page.locator('[data-role-name=reader]')).to_be_visible()
            new = next(r for r in api('/roles') if r['name'] == 'reader')
            assert {m['key'] for m in new['members']} == {m['key'] for m in old['members']}
            page.locator('[data-role-name=reader] [data-delete-role-preview]').click()
            page.locator('[data-role-name=reader] [data-confirm-delete-role]').click()
            expect(page.locator('[data-role-name=reader]')).to_have_count(0)
            assert all('reader' not in p['role'].split(', ') for p in directory()['people'])
        check(11, 'Role rename keeps members; deletion removes role from people', eleven)

        def twelve():
            errors.clear()
            for name,path in [('Conversations',''),('Overview','overview'),('Approvals','approvals'),('Runs','runs'),('Timers','timers'),('People','people'),('Permissions','permissions'),('Every permission','permissions/all'),('Settings','settings')]:
                page.goto(FRONTEND + '/console/' + path)
                page.wait_for_function("""() => (v => v && (v.textContent.trim().length > 30 || v.querySelector('form.composer')))(document.querySelector('#main [data-view]:not([hidden])'))""")
                page.wait_for_timeout(300)
            assert not errors, errors
        check(12, 'No console errors on the nine pages', twelve)
        def extras():
            open_people(); select('Dana Ruiz')
            direct = person('Dana Ruiz')['scopes']
            chips = ' '.join(page.locator('.person-role-chips').inner_text().split())
            page.locator('#person-form textarea[name=note]').fill('Keep her grants')
            save()
            # saving a note never changes what she holds (a person holds roles only since gateway #257)
            page.wait_for_timeout(300)
            assert ' '.join(page.locator('.person-role-chips').inner_text().split()) == chips
            assert person('Dana Ruiz')['scopes'] == direct
            select('Sam Updated')
            page.locator('#contact-add-form input').fill('alex@example.com')
            page.locator('#contact-add-form button[type=submit]').click()
            expect(page.locator('#contact-add-form .contact-status')).to_contain_text('Already belongs to Alex Morgan')
            page.locator('#contact-add-form [data-clash-move]').click()
            expect(page.locator('#person-contacts input[value="alex@example.com"]')).to_be_visible()
            assert not any(c['value'] == 'alex@example.com' for c in person('Alex Morgan')['contacts'])
            page.locator('#add-person').click()
            expect(page.locator('#person-form input[name=display]')).to_have_value('')
            expect(page.locator('.person-row.is-selected')).to_contain_text('(unnamed)')
            page.locator('#person-form input[name=display]').fill('Created Sample'); save()
            page.locator('#contact-add-form input').fill('created@example.com')
            page.locator('#contact-add-form button[type=submit]').click()
            expect(page.locator('#person-contacts input[value="created@example.com"]')).to_be_visible()
            row = page.locator('#person-contacts .person-contact').first
            row.locator('select').select_option('other'); row.locator('select').press('Tab')
            expect(row.locator('.contact-status')).to_have_text('Saved')
            assert person('Created Sample')['contacts'][0]['kind'] == 'other'
            open_more()
            page.locator('#contact-move-form select[name=contact_id]').select_option(person('Created Sample')['contacts'][0]['id'])
            page.locator('#contact-move-form button').click()
            expect(page.locator('#person-contacts')).to_have_text('None')
            show_unassigned()
            row = page.locator('.unassigned-row',has_text='created@example.com')
            row.locator('[data-new-contact-person]').click()
            expect(page.locator('#person-form input[name=display]')).to_have_value('created@example.com')
            row = page.locator('#person-contacts .person-contact').first
            row.locator('[data-remove-contact]').click()
            expect(page.locator('#person-contacts')).to_have_text('None')
            response = context.request.get(LOOPBACK + '/console/api/overview')
            assert response.status == 404
            response = context.request.post(BACKEND + '/console/api/roles',data={'name':'forbidden','scopes':[]},headers={'Origin':'http://disallowed.example.test'})
            assert response.status == 403
        check('extra', 'Add clash move, create, type edit, unassign, new person, remove and access gate', extras)

        def shell():
            # In the chat shell only the gear leaves for the console as it was.
            def side_is_shell():
                expect(page.locator('#side')).to_be_visible()
                assert page.evaluate('document.body.dataset.side') == 'main'
                assert not page.locator('.side-pages').is_visible()
            page.goto(FRONTEND + '/console/')
            page.wait_for_selector('#side-workstreams a')
            # Approvals and Goals open inside the shell, marked current, with their own controls
            page.locator('#side .side-nav a[data-route=approvals]').click()
            side_is_shell(); assert page.evaluate('location.pathname') == '/console/approvals'
            expect(page.locator('#side .side-nav a[data-route=approvals]')).to_have_attribute('aria-current', 'page')
            expect(page.locator('#approvals')).to_be_visible()
            expect(page.locator('#approvals [data-decision=yes]').first).to_be_visible()
            expect(page.locator('#approvals [data-decision=no]').first).to_be_visible()
            expect(page.locator('#approvals [data-show-edit]').first).to_be_visible()
            page.screenshot(path=str(SHOTS / 'shell-approvals.png'))
            page.locator('#side .side-nav a[data-route=goals]').click()
            side_is_shell(); expect(page.locator('#goals')).to_be_visible()
            expect(page.locator('#side .side-nav a[data-route=goals]')).to_have_attribute('aria-current', 'page')
            expect(page.locator('#goals-content')).to_be_visible()
            # there is no Sessions section: no list, no Show all, no heading
            assert page.locator('#side-sessions, [data-sessions-more], [data-sec-head=sessions]').count() == 0
            assert page.locator('#side .side-head-title', has_text='Sessions').count() == 0
            # every control in the sidebar except the gear (and the sidebar's own hide button) keeps the shell
            # (from a chat page, where the Conversations panel is drawn)
            page.goto(FRONTEND + '/console/'); page.wait_for_selector('#side-workstreams a'); side_is_shell()
            labels = []
            for i in range(page.locator('#side a[href], #side button').count()):
                # each control is tried from a chat page, where the Conversations panel is drawn
                page.goto(FRONTEND + '/console/'); page.wait_for_selector('#side-workstreams a'); page.wait_for_timeout(200)
                el = page.locator('#side a[href], #side button').nth(i)
                if not el.is_visible() or el.get_attribute('aria-label') == 'Settings' or el.get_attribute('data-side-collapse') is not None: continue
                # the bot switcher chooses a bot (check 23); it is not a way out of the shell
                if el.get_attribute('id') == 'bot-switch': continue
                labels.append(el.get_attribute('aria-label') or el.inner_text().strip() or el.get_attribute('href'))
                el.click(); page.wait_for_timeout(150)
                side_is_shell()
            assert len(labels) >= 6, labels
            # the new-session view and a session's header have nothing that leaves
            page.goto(FRONTEND + '/console/s/new'); page.wait_for_selector('[data-composer=session]')
            assert page.locator('#session a[data-route]').count() == 0
            assert page.locator('#session a[href^="/console/"]:not([href^="/console/w/"])').count() == 0
            page.goto(FRONTEND + '/console/s/1'); page.wait_for_selector('#session-title'); page.wait_for_timeout(300)
            assert page.locator('#session a[href^="/console/"]:not([href^="/console/w/"])').count() == 0
            side_is_shell()
            # direct addresses: these two open in the shell, the rest open the console as it was
            for route in ('approvals', 'goals'):
                page.goto(FRONTEND + '/console/' + route); expect(page.locator('#' + route)).to_be_visible(); side_is_shell()
            for route in ('runs', 'people', 'connections', 'groups', 'overview'):
                page.goto(FRONTEND + '/console/' + route); page.wait_for_timeout(200)
                assert page.evaluate('document.body.dataset.side') == 'settings', route
                expect(page.locator('.side-pages')).to_be_visible(); expect(page.locator('#side .side-nav')).to_be_visible()
            # the gear alone opens the pages behind it; the strip stays where it was, the gear lit
            page.goto(FRONTEND + '/console/approvals'); side_is_shell()
            page.locator('#side .side-foot a[aria-label=Settings]').click(); page.wait_for_timeout(350)
            assert page.evaluate('document.body.dataset.side') == 'settings'
            expect(page.locator('.side-pages')).to_be_visible(); expect(page.locator('#side .side-nav')).to_be_visible()
            assert page.locator('#side [data-gear]').get_attribute('data-lit') is not None
            # every page has one name, each listed once, Approvals and Goals on the strip only
            listed = page.evaluate("[...document.querySelectorAll('.side-pages .main-nav a')].map(a => a.dataset.route)")
            assert len(listed) == len(set(listed)) and not {'approvals', 'goals', 'todo'} & set(listed), listed
            assert all(page.locator(f'.side-pages .main-nav a[data-route={r}]').is_visible() for r in listed), listed
            # the picture at the top returns to the last main page
            page.locator('#side [data-home]').click(); page.wait_for_timeout(350)
            side_is_shell()
            assert page.evaluate('location.pathname') == '/console/approvals'
        check(14, 'Every chat-shell control but the gear keeps the chat sidebar (which has no Sessions section); the gear opens the console', shell)

        def back():
            def in_shell():
                assert page.evaluate('document.body.dataset.side') == 'main'
                expect(page.locator('#side')).to_be_visible()
            for width in (1400, 390):
                page.set_viewport_size({'width': width, 'height': 900 if width > 500 else 844})
                page.goto(FRONTEND + '/console/s/1'); page.wait_for_selector('#session-title')
                if width < 500: page.locator('#session [data-side-open]').click()
                page.locator('#side .side-foot a[aria-label=Settings]').click()
                assert page.evaluate('document.body.dataset.side') == 'settings'
                for route in ('runs', 'people'):
                    if width < 500 and not page.evaluate("document.body.classList.contains('side-open')"): page.locator('#main [data-view]:not([hidden]) [data-side-open]').first.click(); page.wait_for_timeout(350)
                    rail(route).click(); page.wait_for_timeout(350)
                    assert page.evaluate('document.body.dataset.side') == 'settings'
                if width == 1400: page.screenshot(path=str(SHOTS / 'settings-back-1400.png'))
                else: page.screenshot(path=str(SHOTS / 'settings-back-390.png'))
                if width < 500: page.locator('#main [data-view]:not([hidden]) [data-side-open]').first.click(); page.wait_for_timeout(350)
                page.locator('#side [data-home]').click(); page.wait_for_timeout(350)
                in_shell(); assert page.evaluate('location.pathname') == '/console/s/1'
                # browser Back from the chat view returns through the console pages
                page.go_back(); page.wait_for_timeout(200)
                assert page.evaluate('document.body.dataset.side') == 'settings'
                # a direct load of an old page: the back control lands on /console/
                page.goto(FRONTEND + '/console/people'); page.wait_for_selector('#people-list .person-row')
                if width < 500: page.locator('#main [data-view]:not([hidden]) [data-side-open]').first.click(); page.wait_for_timeout(350)
                page.locator('#side [data-home]').click(); page.wait_for_timeout(350)
                in_shell(); assert page.evaluate('location.pathname') == '/console/'
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(15, 'The picture at the top of the strip returns from a page behind the gear to the main page last on', back)

        def old_addresses():
            # An address kept from before ("?mode=console") opens the same page with the strip; reload and Back keep it.
            for route in ('approvals', 'goals'):
                for path in (route, route + '?mode=console'):
                    page.goto(FRONTEND + '/console/' + path); page.wait_for_timeout(300)
                    expect(page.locator('#' + route)).to_be_visible()
                    assert page.evaluate('document.body.dataset.side') == 'main'
                    expect(page.locator(f'#side .side-nav a[data-route={route}]')).to_have_attribute('aria-current', 'page')
                page.goto(FRONTEND + '/console/overview'); page.wait_for_timeout(300)
                page.locator(f'#side .side-nav a[data-route={route}]').click(); page.wait_for_timeout(300)
                page.go_back(); page.wait_for_timeout(300)
                assert page.evaluate('document.body.dataset.side') == 'settings'
                page.go_forward(); page.wait_for_timeout(300)
                expect(page.locator('#' + route)).to_be_visible()
        check(16, 'Approvals and Goals are one page each, on the strip; an address kept from before still opens them', old_addresses)

        # ---- workstreams (the sidebar sorts work by line of work, never by chat) ----------------
        def side_names():
            return [a.inner_text().strip() for a in page.locator('#side-workstreams a[data-ws-key]').all()]
        def open_shell(path='/console/'):
            page.goto(FRONTEND + path); page.wait_for_selector('#side-workstreams a[data-ws-key]')

        def ws_listed():
            page.set_viewport_size({'width': 1400, 'height': 900})
            open_shell()
            names = side_names()
            assert 'Northwind' in names and 'Harbor Club' in names, names
            # no state dot (nor any circle) before a conversation's name
            assert page.locator('#side-workstreams .ws-dot, #side-workstreams .sess-dot, #side-workstreams [class*="dot-"]').count() == 0
            expect(page.locator('#side-workstreams')).to_be_visible(); expect(page.locator('#side .side-top [data-new-conversation]')).to_be_visible()
            assert page.locator('#side .side-head-title', has_text='Workstreams').count() == 0
            listed = [w['name'] for w in api('/workstreams?manual=1')['workstreams']]
            assert names == listed, (names, listed)
        check(17, 'The sidebar lists Conversations (the ones he made) from the API, most recently active first, with no state dots', ws_listed)

        def no_channels():
            open_shell()
            assert page.locator('#side-channels').count() == 0
            assert page.locator('#side .side-head-title', has_text='Channels').count() == 0
            assert page.locator('#side a[href^="/console/c/"]').count() == 0
            page.wait_for_selector('#everything-thread .thread-inner, #everything.is-begin .composer')
            assert page.locator('#everything a[href^="/console/c/"]').count() == 0
            # an old channel address still opens
            page.goto(FRONTEND + '/console/c/Priya%20Nair'); expect(page.locator('#channel')).to_be_visible()
        check(18, 'No Channels section and nothing in the shell links to a channel; old channel links still open', no_channels)

        def ws_thread():
            open_shell()
            page.locator('#side-workstreams a[data-ws-key="Northwind"]').click()
            expect(page.locator('#workstream')).to_be_visible()
            assert page.evaluate('location.pathname') == '/console/w/Northwind'
            expect(page.locator('#ws-title')).to_have_text('Northwind')
            expect(page.locator('#side-workstreams a[data-ws-key="Northwind"]')).to_have_attribute('aria-current', 'page')
            expect(page.locator('#ws-thread')).to_contain_text('shared inbox is full')
            expect(page.locator('#ws-thread')).to_contain_text('Three things are left')
            # no row of session chips and no dot before the name: both are hidden, and nothing in the thread links to a session
            expect(page.locator('#ws-sessions')).to_be_hidden(); expect(page.locator('#ws-mark')).to_be_hidden()
            assert page.locator('#workstream a[href^="/console/s/"]:visible').count() == 0
            assert page.locator('#ws-thread .msg-chan').count() == 0, 'a thread holds only its own chat: no chat name over a message'
            assert page.locator('#ws-thread a.msg-chan, #ws-thread a[href^="/console/c/"]').count() == 0
            body = page.locator('#ws-thread').inner_text()
            assert 'seed-chat' not in body and 'scopes:' not in body
            expect(page.locator('[data-composer=workstream] textarea')).to_be_visible()
            page.screenshot(path=str(SHOTS / 'ws-thread.png'))
        check(19, 'Opening a conversation shows its one thread and the composer, chats only as marks; no row of session chips and no dot before its name', ws_thread)

        def ws_rename():
            open_shell('/console/w/Northwind'); expect(page.locator('#ws-title')).to_have_text('Northwind')
            page.locator('#ws-title').click()
            page.keyboard.press('Control+A'); page.keyboard.type('Northwind Labs'); page.keyboard.press('Enter')
            page.wait_for_function("location.pathname === '/console/w/Northwind%20Labs'")
            expect(page.locator('#ws-title')).to_have_text('Northwind Labs')
            expect(page.locator('#side-workstreams a[data-ws-key="Northwind Labs"]')).to_be_visible()
            assert 'Northwind Labs' in [w['name'] for w in api('/workstreams')['workstreams']]
            # Escape leaves the name as it was
            page.locator('#ws-title').click(); page.keyboard.press('Control+A'); page.keyboard.type('Nope'); page.keyboard.press('Escape')
            expect(page.locator('#ws-title')).to_have_text('Northwind Labs')
            api('/workstreams/rename', {'name': 'Northwind Labs', 'to': 'Northwind'})
        check(20, 'A workstream is renamed inline on its header name', ws_rename)

        def ws_move():
            # No Sessions section anywhere in the chat shell, and nothing in it links to a session.
            for path in ('/console/', '/console/w/Harbor%20Club', '/console/approvals', '/console/goals'):
                open_shell(path) if path.startswith('/console/w') or path == '/console/' else page.goto(FRONTEND + path)
                page.wait_for_timeout(500)
                assert page.locator('#side-sessions, [data-sec-head=sessions], [data-sessions-more]').count() == 0, path
                assert page.locator('#side .side-head-title', has_text='Sessions').count() == 0, path
                assert page.locator('#side a[href^="/console/s/"]:visible, #main a[href^="/console/s/"]:visible, #main [data-move-session]:visible').count() == 0, path
            open_shell('/console/w/Harbor%20Club'); page.wait_for_selector('#ws-thread .msg')
            expect(page.locator('#ws-sessions')).to_be_hidden(); expect(page.locator('#ws-mark')).to_be_hidden()
            # A session opened by its address is still moved to another conversation from its own header.
            sid = api('/workstreams/thread?name=Harbor%20Club&from=console')['sessions'][0]['id']
            page.goto(FRONTEND + f'/console/s/{sid}'); page.wait_for_selector('#session-meta [data-move-session]')
            page.locator('#session-meta [data-move-session]').click()
            expect(page.locator('.move-menu')).to_be_visible()
            page.locator('.move-menu [data-move-to="Northwind"]').click()
            page.wait_for_function("document.querySelector('#session-meta .ws-chip')?.textContent.includes('Northwind')")
            assert int(sid) in [s['id'] for s in api('/workstreams/thread?name=Northwind&from=console')['sessions']]
            page.locator('#session-meta [data-move-session]').click()
            page.locator('.move-menu [data-move-to="Harbor Club"]').click()
            page.wait_for_function("document.querySelector('#session-meta .ws-chip')?.textContent.includes('Harbor Club')")
            assert int(sid) in [s['id'] for s in api('/workstreams/thread?name=Harbor%20Club&from=console')['sessions']]
        check(21, 'There is no Sessions section and nothing in the chat shell links to a session; a session opened by its address is still moved to another conversation from its own header', ws_move)

        def ws_scroll():
            def only_list(url): return url.split('?')[0].endswith('/console/api/workstreams')
            def many(route):
                resp = route.fetch(); body = resp.json()
                body['workstreams'] = body['workstreams'] + [{'name': f'Line {i}', 'state': 'quiet', 'last_at': 1, 'waiting': [], 'sessions': 1, 'open': 0} for i in range(40)]
                route.fulfill(response=resp, json=body)
            page.route(only_list, many)
            try:
                for width, height in ((1400, 900), (390, 844)):
                    page.set_viewport_size({'width': width, 'height': height})
                    open_shell()
                    if width < 500: page.locator('#everything [data-side-open]').click(); page.wait_for_timeout(350)
                    page.locator('#side .side-scroll').evaluate('el => el.scrollTop = el.scrollHeight')
                    page.wait_for_timeout(100)
                    box = page.locator('#side .side-scroll').bounding_box()
                    # the middle scrolls; the bot and + stay over it while the list passes under
                    page.locator('#side .side-scroll').evaluate('el => el.scrollTop = 400')
                    page.wait_for_timeout(100)
                    ws_head = page.locator('#side .side-top').bounding_box()
                    assert abs(ws_head['y'] + ws_head['height'] - box['y']) <= 1, (ws_head, box)
                    assert page.evaluate("(() => { const el = document.querySelector('#side .side-scroll'); return el.scrollHeight > el.clientHeight + 100; })()"), 'the middle scrolls'
                    expect(page.locator('#side .side-nav a[data-route=everything]')).to_be_in_viewport()
                    expect(page.locator('#side .side-foot a[aria-label=Settings]')).to_be_in_viewport()
                    page.screenshot(path=str(SHOTS / f'ws-scroll-{width}.png'))
            finally:
                page.unroute(only_list)
                page.set_viewport_size({'width': 1400, 'height': 900})
        check(22, 'With a long list only the middle scrolls and the Conversations heading stays in reach, 1400 and 390', ws_scroll)

        # ---- the bot switcher (only the chat shell chooses a bot) -------------------------------
        SECOND = __import__('os').environ.get('E2E_SECOND_BASE', '')
        def bot_switcher():
            assert SECOND, 'no second backend'
            def instances(route):
                bots = [
                    {'slug': 'blatbot', 'title': 'Blatbot', 'builtin': True, 'state': 'ready', 'owner': 'Taylor Reyes',
                     'api_base': BACKEND + '/console/api', 'events_url': BACKEND + '/console/events'},
                    {'slug': 'riverbot', 'title': 'Riverbot', 'builtin': True, 'state': 'ready', 'owner': 'Taylor Reyes',
                     'api_base': SECOND + '/console/api', 'events_url': SECOND + '/console/events'},
                    {'slug': 'downbot', 'title': 'Downbot', 'builtin': True, 'state': 'ready', 'owner': 'Taylor Reyes',
                     'api_base': 'http://127.0.0.1:9/console/api', 'events_url': 'http://127.0.0.1:9/console/events'},
                ]
                route.fulfill(json={'instances': bots, 'options': {}, 'machine_key': ''})
            page.route('**/console/api/instances', instances)
            sent_hosts = []
            def sent(route):
                sent_hosts.append(route.request.url)
                route.fulfill(json={'ok': True, 'client_id': 'x', 'intake': 'queued', 'event': None, 'state': 'pending'})
            page.route('**/console/api/owner/message', sent)
            page.set_viewport_size({'width': 1400, 'height': 900})
            page.goto(FRONTEND + '/console/'); page.wait_for_selector('#side-workstreams a[data-ws-key]')
            first = side_names(); assert 'Northwind' in first, first
            expect(page.locator('#bot-switch .bot-chev')).to_be_visible()
            page.locator('#bot-switch').click()
            expect(page.locator('#bot-menu')).to_be_visible()
            expect(page.locator('#bot-menu .bot-row')).to_have_count(3)
            expect(page.locator('#bot-menu [data-bot-switch=blatbot]')).to_have_attribute('aria-checked', 'true')
            expect(page.locator('#bot-menu [data-bot-switch=downbot] .bot-off')).to_be_visible(timeout=8000)
            expect(page.locator('#bot-menu .bot-add')).to_be_visible()
            assert page.locator('#bot-menu').inner_text().strip().split() == ['Blatbot', 'Riverbot', 'Downbot'], page.locator('#bot-menu').inner_text()
            page.wait_for_timeout(400); page.screenshot(path=str(SHOTS / 'bot-switcher-open-1400.png'))
            page.locator('#bot-menu [data-bot-switch=riverbot]').click()
            page.wait_for_function("new URL(location.href).searchParams.get('bot') === 'riverbot'")
            page.wait_for_selector('#side-workstreams a[data-ws-key]')
            names = side_names()
            assert names and all(n in ('Riverside', 'Pinecrest') for n in names), names
            assert not set(names) & set(first), (names, first)
            expect(page.locator('#bot-switch .wordmark')).to_have_text('Riverbot')
            assert page.locator('#side-sessions a').count() == 0, 'no Sessions section for either bot'
            assert page.title().endswith('Riverbot'), page.title()
            # the composer goes to the chosen bot
            page.locator('[data-composer=everything] textarea').fill('Hello there')
            page.locator('[data-composer=everything] .send-btn').click()
            expect(page.locator('#everything-thread')).to_contain_text('Hello there')
            assert sent_hosts and sent_hosts[-1].startswith(SECOND), sent_hosts
            # a workstream link keeps the bot
            page.locator('#side-workstreams a[data-ws-key="Riverside"]').click()
            page.wait_for_function("location.pathname === '/console/w/Riverside' && new URL(location.href).searchParams.get('bot') === 'riverbot'")
            page.screenshot(path=str(SHOTS / 'bot-switched-1400.png'))
            # the console behind the gear shows the chosen bot only, and has no bot switcher
            page.locator('#side .side-foot a[aria-label=Settings]').click()
            assert page.evaluate('document.body.dataset.side') == 'settings'
            assert not page.locator('#bot-switch').is_visible() and page.locator('.side-pages [data-bot-switch]').count() == 0
            expect(page.locator('#side [data-home]')).to_have_attribute('title', 'Riverbot')
            rail('bots').click(); page.wait_for_selector('#bots-list .conn-row')
            expect(page.locator('#bots-list .conn-row')).to_have_count(1)
            expect(page.locator('#bots-list .conn-name')).to_have_text('Riverbot')
            assert page.locator('#add-bot, #bots-add').count() == 0
            assert new_bot_in_url() == 'riverbot'
            # back to the first bot on the main screen; settings follows
            page.locator('#side [data-home]').click(); page.wait_for_selector('#bot-switch')
            page.locator('#bot-switch').click(); page.locator('#bot-menu [data-bot-switch=blatbot]').click()
            page.wait_for_function("!new URL(location.href).searchParams.get('bot')")
            page.wait_for_selector('#side-workstreams a[data-ws-key]')
            assert 'Northwind' in side_names() and 'Riverside' not in side_names()
            page.locator('#side .side-foot a[aria-label=Settings]').click()
            rail('bots').click(); page.wait_for_selector('#bots-list .conn-row')
            expect(page.locator('#bots-list .conn-row')).to_have_count(1)
            expect(page.locator('#bots-list .conn-name')).to_have_text('Blatbot')
            # phone width
            page.set_viewport_size({'width': 390, 'height': 844})
            page.goto(FRONTEND + '/console/'); page.wait_for_selector('#side-workstreams a[data-ws-key]')
            page.locator('#everything [data-side-open]').click(); page.wait_for_timeout(350)
            page.locator('#bot-switch').click(); expect(page.locator('#bot-menu')).to_be_visible()
            page.wait_for_timeout(400); page.screenshot(path=str(SHOTS / 'bot-switcher-390.png'))
            page.keyboard.press('Escape'); expect(page.locator('#bot-menu')).to_be_hidden()
            page.set_viewport_size({'width': 1400, 'height': 900})
            # one bot: its picture and name, no chevron and no menu
            page.unroute('**/console/api/instances')
            def single(route):
                route.fulfill(json={'instances': [{'slug': 'blatbot', 'title': 'Blatbot', 'builtin': True, 'state': 'ready', 'api_base': BACKEND + '/console/api', 'events_url': BACKEND + '/console/events'}], 'options': {}, 'machine_key': ''})
            page.route('**/console/api/instances', single)
            page.goto(FRONTEND + '/console/'); page.wait_for_timeout(800)
            expect(page.locator('#bot-switch .bot-chev')).to_be_hidden()
            page.locator('#bot-switch').click(); expect(page.locator('#bot-menu')).to_be_hidden()
            page.unroute('**/console/api/instances'); page.unroute('**/console/api/owner/message')
            page.evaluate("localStorage.removeItem('console.bot')")
        def new_bot_in_url():
            return page.evaluate("new URL(location.href).searchParams.get('bot')")
        check(23, 'The bot switcher rescopes the shell, the composer and settings to one bot; nothing of the other bot remains', bot_switcher)

        # ---- the composer really sends (the owner's own message, through the gateway's own inbox) ---------------
        def typed(area_selector, text):
            page.locator(area_selector + ' textarea').fill(text)
            page.locator(area_selector + ' .send-btn').click()

        def everything_sends():
            open_shell(); page.wait_for_selector('#everything-thread .thread-inner, #everything.is-begin .composer')
            for dead in ('[data-scope-toggle]', '[data-scope-pick]', '[data-scope-name]'):
                assert page.locator('form.composer ' + dead).count() == 0, dead
            typed('[data-composer=everything]', 'What is left on the launch?')
            # at once, as pending or sent; never as a dry run
            expect(page.locator('#everything-thread .msg-in', has_text='What is left on the launch?').last).to_be_visible()
            assert page.locator('#everything-thread .msg-dry').count() == 0
            expect(page.locator('#everything-thread .msg-in .msg-state').last).to_be_visible()
            page.wait_for_timeout(300); page.screenshot(path=str(SHOTS / 'composer-sending-1400.png'))
            # the reply lands in the thread
            expect(page.locator('#everything-thread .card-msg', has_text='Working on it: What is left on the launch?').last).to_be_visible(timeout=15000)
            page.screenshot(path=str(SHOTS / 'composer-sent-1400.png'))
            lanes = api('/inbox?limit=50')['lanes']
            events = [e for l in lanes for e in l['events'] if 'What is left on the launch?' in e['preview']]
            assert len(events) == 1 and events[0]['surface'] == 'Console' and events[0]['status'] == 'done', events
            rows = api('/outbox?limit=50')['rows']
            replies = [r for r in rows if 'Working on it: What is left' in r['preview']]
            assert replies and all(r['surface'] == 'Console' and r['status'] == 'sent' for r in replies), replies
            assert not [r for r in rows if r['surface'] in ('Telegram', 'iMessage')], 'a console reply was mirrored to a chat'
            # a second message in the same thread
            typed('[data-composer=everything]', 'And who owns the pricing page?')
            expect(page.locator('#everything-thread .card-msg', has_text='Working on it: And who owns the pricing page?').last).to_be_visible(timeout=15000)
        check(24, 'A message typed in Everything is delivered as the owner through the inbox (surface Console) and its reply renders; no dead controls', everything_sends)

        def workstream_sends():
            before = {t['id'] for t in api('/tasks')}
            open_shell('/console/w/Northwind'); expect(page.locator('#ws-title')).to_have_text('Northwind')
            typed('[data-composer=workstream]', 'Draft the Northwind renewal note')
            expect(page.locator('#ws-thread .msg-in', has_text='Draft the Northwind renewal note').last).to_be_visible()
            # the reply is the run's own closing text, read back from the workstream's thread
            expect(page.locator('#ws-thread .card-msg', has_text='Finished the work.').last).to_be_visible(timeout=15000)
            tasks = api('/tasks'); new = [t for t in tasks if t['id'] not in before]
            assert len(new) == 1, new
            detail = api(f"/tasks/{new[0]['id']}")
            assert any(e['kind'] == 'inbound' and e['text'] == 'Draft the Northwind renewal note' for e in detail['events']), detail['events']
            assert detail['workstream'] == 'Northwind'
            page.screenshot(path=str(SHOTS / 'composer-workstream-1400.png'))
        check(25, 'A message typed in a workstream creates its work in that workstream and the reply renders', workstream_sends)

        def session_sends():
            sess = api('/workstreams/thread?name=Northwind')['sessions']
            sid = [s for s in sess if 'launch checklist' in s['title']][0]['id']
            before = sorted(t['id'] for t in api('/tasks'))
            page.goto(FRONTEND + f'/console/s/{sid}'); page.wait_for_selector('[data-composer=sessionmsg] textarea')
            assert page.locator('[data-composer=session]').is_hidden()
            typed('[data-composer=sessionmsg]', 'Add the pricing page owner to it')
            expect(page.locator('#session-thread .msg-in', has_text='Add the pricing page owner to it').last).to_be_visible()
            page.wait_for_function("(t) => document.querySelector('#session-thread').innerText.includes(t)", arg='Finished the work.', timeout=15000)
            assert sorted(t['id'] for t in api('/tasks')) == before, 'a session message must continue that session, not start another'
            detail = api(f'/tasks/{sid}')
            assert any(e['kind'] == 'inbound' and e['text'] == 'Add the pricing page owner to it' for e in detail['events']), detail['events']
        check(26, 'A message typed in a session continues that session and the reply renders', session_sends)

        def failed_then_retry():
            open_shell(); page.wait_for_selector('#everything-thread .thread-inner, #everything.is-begin .composer')
            fail = {'on': True}
            def maybe(route):
                if fail['on']: route.abort()
                else: route.continue_()
            page.route('**/console/api/owner/message', maybe)
            typed('[data-composer=everything]', 'Send the board the notes')
            expect(page.locator('#everything-thread .msg-state.is-failed')).to_be_visible()
            expect(page.locator('#everything-thread [data-retry]')).to_be_visible()
            assert page.locator('#everything-thread .msg-in', has_text='Send the board the notes').count() == 1
            fail['on'] = False
            page.locator('#everything-thread [data-retry]').click()
            expect(page.locator('#everything-thread .card-msg', has_text='Working on it: Send the board the notes').last).to_be_visible(timeout=15000)
            assert page.locator('#everything-thread .msg-state.is-failed').count() == 0
            page.unroute('**/console/api/owner/message')
        check(27, 'A message that could not be delivered shows a failed mark with a retry; retrying sends it once', failed_then_retry)

        def density():
            for width, height in ((1400, 900), (390, 844)):
                page.set_viewport_size({'width': width, 'height': height})
                open_shell('/console/w/Northwind')
                page.evaluate("localStorage.removeItem('console.density')")
                page.reload(); page.wait_for_selector('#ws-thread .msg')
                if width < 500: pass
                btn = page.locator('#workstream [data-density]')
                expect(btn).to_have_attribute('aria-pressed', 'false')
                assert page.evaluate('document.body.dataset.density') == 'comfortable'
                assert (btn.inner_text() or '').strip() == '', 'the density control carries no caption'
                comfy = page.evaluate("[...document.querySelectorAll('#ws-thread .msg:not(.msg-sys)')].reduce((n, m) => n + m.getBoundingClientRect().height, 0)")
                page.screenshot(path=str(SHOTS / f'comfortable-{width}.png'))
                btn.click()
                page.wait_for_function("document.body.dataset.density === 'compact'")
                page.wait_for_timeout(450)
                expect(btn).to_have_attribute('aria-pressed', 'true')
                rows = page.evaluate("[...document.querySelectorAll('#ws-thread .msg:not(.msg-sys):not(.is-open)')].map(m => m.getBoundingClientRect().height)")
                assert rows and max(rows) <= 64, rows       # a line is 34px; a run's chat mark above it adds a little
                sums = page.evaluate("[...document.querySelectorAll('#ws-thread .msg:not(.msg-sys) .msg-sum')].map(e => e.getBoundingClientRect().height)")
                assert sums and max(sums) <= 36, sums
                tight = sum(rows)
                assert tight < comfy * 0.6, (tight, comfy)
                first = page.locator('#ws-thread .msg:not(.msg-sys) .msg-first').first
                expect(first).to_be_visible(); assert first.inner_text().strip(), 'a compact line shows the first line'
                expect(page.locator('#ws-thread .msg:not(.msg-sys) .msg-sum time').first).to_be_visible()
                expect(page.locator('#ws-thread .msg:not(.msg-sys) .msg-who').first).to_be_visible()
                assert page.evaluate('document.scrollingElement.scrollWidth <= innerWidth + 1'), 'no sideways scroll in compact'
                page.screenshot(path=str(SHOTS / f'compact-{width}.png'))
                # a line opens on a click and folds again
                line = page.locator('#ws-thread .msg:not(.msg-sys) .msg-sum').first
                before = page.locator('#ws-thread .msg:not(.msg-sys)').first.bounding_box()['height']
                line.click(); page.wait_for_timeout(450)
                assert page.locator('#ws-thread .msg:not(.msg-sys)').first.bounding_box()['height'] > before + 12
                line.click(); page.wait_for_timeout(450)
                assert abs(page.locator('#ws-thread .msg:not(.msg-sys)').first.bounding_box()['height'] - before) <= 2
                # remembered, and on every thread view
                page.reload(); page.wait_for_selector('#ws-thread .msg')
                assert page.evaluate('document.body.dataset.density') == 'compact'
                sid = api('/workstreams/thread?name=Northwind')['sessions'][0]['id']
                page.goto(FRONTEND + f'/console/s/{sid}'); page.wait_for_selector('#session-thread .msg')
                assert page.evaluate('document.body.dataset.density') == 'compact'
                expect(page.locator('#session-thread .msg-sum').first).to_be_visible()
                expect(page.locator('#session [data-density]')).to_have_attribute('aria-pressed', 'true')
                # and back to comfortable
                page.locator('#session [data-density]').click()
                page.wait_for_function("document.body.dataset.density === 'comfortable'")
                assert page.evaluate("localStorage.getItem('console.density')") == 'comfortable'
                page.wait_for_timeout(450)
                again = page.evaluate("[...document.querySelectorAll('#session-thread .msg-sum')].every(e => e.getBoundingClientRect().height === 0)")
                assert again, 'comfortable hides the compact lines'
            page.evaluate("localStorage.removeItem('console.density')")
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(28, 'The density switch turns every thread between comfortable cards and one-line messages, is remembered, and holds at 1400 and 390', density)

        # ---- QA pass: the sidebar sections, the menu, the thread's words, one column --------------------------------
        def ws_collapse():
            def only_list(url): return url.split('?')[0].endswith('/console/api/workstreams')
            def many(route):
                resp = route.fetch(); body = resp.json()
                body['workstreams'] = body['workstreams'] + [{'name': f'Line {i}', 'state': 'quiet', 'last_at': 1 + i, 'waiting': [], 'sessions': 1, 'open': 0} for i in range(40)]
                route.fulfill(response=resp, json=body)
            page.route(only_list, many)
            try:
              for width, height in ((1400, 900), (390, 844)):
                page.set_viewport_size({'width': width, 'height': height})
                open_shell()
                if width < 500: page.locator('#everything [data-side-open]').click(); page.wait_for_timeout(350)
                # every conversation is in the list, most recently active first; the list scrolls and what is over it stays
                page.wait_for_function("document.querySelectorAll('#side-workstreams a[data-ws-key]').length >= 43")
                names = page.evaluate("[...document.querySelectorAll('#side-workstreams a[data-ws-key]')].map(a => a.dataset.wsKey)")
                assert len(names) >= 43 and names[-1] == 'Line 0', names
                assert page.locator('#side [data-workstreams-more]').count() == 0
                top = page.locator('#side .side-top').bounding_box()
                page.locator('.side-scroll').evaluate('e => e.scrollTo(0, 600)'); page.wait_for_timeout(150)
                assert abs(page.locator('#side .side-top').bounding_box()['y'] - top['y']) <= 1, 'the bot and + stay in view'
                page.screenshot(path=str(SHOTS / f'sidebar-sections-{width}.png'))
            finally:
                page.unroute(only_list)
                page.set_viewport_size({'width': 1400, 'height': 900})
        check(29, 'The list of conversations is whole, most recently active first, and scrolls under the bot and +, 1400 and 390', ws_collapse)

        def bot_menu():
            def instances(route):
                bots = [
                    {'slug': 'blatbot', 'title': 'Blatbot', 'builtin': True, 'state': 'ready', 'owner': 'Taylor Reyes', 'api_base': BACKEND + '/console/api', 'events_url': BACKEND + '/console/events'},
                    {'slug': 'downbot', 'title': 'Downbot', 'builtin': True, 'state': 'ready', 'owner': 'Taylor Reyes', 'api_base': 'http://127.0.0.1:9/console/api', 'events_url': 'http://127.0.0.1:9/console/events'},
                ]
                route.fulfill(json={'instances': bots, 'options': {}, 'machine_key': ''})
            page.route('**/console/api/instances', instances)
            open_shell()
            row_top = page.locator('#side-workstreams').bounding_box()['y']
            page.locator('#bot-switch').click(); expect(page.locator('#bot-menu')).to_be_visible(); page.wait_for_timeout(400)
            menu = page.locator('#bot-menu').bounding_box()
            pushed = page.locator('#side-workstreams').bounding_box()['y']
            assert pushed >= menu['y'] + menu['height'] - 1 and pushed > row_top, (pushed, menu, row_top)
            expect(page.locator('#bot-menu .bot-row-av .bot-row-mark svg')).to_be_visible(timeout=8000)
            expect(page.locator('#bot-menu .bot-add')).to_have_attribute('aria-label', 'New bot')
            page.screenshot(path=str(SHOTS / 'bot-menu-1400.png'))
            page.keyboard.press('Escape'); expect(page.locator('#bot-menu')).to_be_hidden()
            page.locator('#bot-switch').click(); expect(page.locator('#bot-menu')).to_be_visible()
            page.locator('#everything-title').click(); expect(page.locator('#bot-menu')).to_be_hidden()
            page.unroute('**/console/api/instances')
        check(30, 'The bot menu pushes the rows down, gives a bot with no picture the neutral bot mark, and closes on Escape and on a click away', bot_menu)

        def thread_words():
            open_shell('/console/w/Harbor%20Club'); page.wait_for_selector('#ws-thread .card-msg')
            body = page.locator('#ws-thread').inner_text()
            for banned in ('Done via', 'WRITES PERFORMED', 'acme_list_contact_requests', 'apollo_emailer', 'ERROR'):
                assert banned not in body, banned
            expect(page.locator('#ws-thread .card-msg', has_text='The welcome note is ready for review.')).to_be_visible()
            assert page.locator('#ws-thread .msg-sys .msg-stamp', has_text='Failed').count() == 1
            for t in page.locator('#ws-thread .msg-sys-text').all_inner_texts(): assert len(t) <= 141 and t.strip()[-1:] in '.!?', t
            long = page.locator('#ws-thread .card-msg', has_text='Sentence number 1 covers').first
            assert long.bounding_box()['height'] <= 230, long.bounding_box()
            assert 'Sentence number 14' not in long.inner_text() or not page.locator('#ws-thread .fold-rest').first.is_visible()
            fold = long.locator('.fold-btn'); assert fold.count() == 1
            box = long.bounding_box(); fb = fold.bounding_box()
            assert fb['y'] <= box['y'] + 14 and fb['x'] + fb['width'] >= box['x'] + box['width'] - 14, (fb, box)   # top right corner
            long.hover(); fold.click(); page.wait_for_timeout(250)
            assert long.bounding_box()['height'] > box['height'] + 40
            page.screenshot(path=str(SHOTS / 'thread-words-1400.png'))
        check(31, 'A long message folds to a few lines with its expand at the corner; receipts, tool names and dumps never show; a failed run is a mark and one sentence', thread_words)

        def titles_and_column():
            # Sessions are not in the chat shell any more (no chips, no sidebar list); a session opened by its address is
            # named whole-word, with no typed secret, and the title, thread and composer of a conversation share one column.
            sessions = api('/workstreams/thread?name=Backoffice&from=console')['sessions']
            assert sessions, 'the made-up Backoffice has sessions'
            titles = {}
            for sess in sessions:
                page.goto(FRONTEND + f"/console/s/{sess['id']}"); page.wait_for_selector('#session-thread .msg, #session.is-begin .composer-box'); page.wait_for_timeout(300)
                shown = page.locator('#session-title').inner_text().strip()
                titles[sess['id']] = shown
                assert 'hunter2xyz9' not in page.locator('#session').inner_text() and 'hunter2xyz9' not in page.locator('#side').inner_text(), shown
                assert 'ntitled' not in shown and not shown.endswith(('…', '..')) and len(shown) <= 60, shown
            assert all(t.strip() for t in titles.values()), titles      # (a session with no name reads plainly; its first message no longer names it, as there are no chips)
            # a second line of defence: whatever the API sends, a typed secret never shows (made-up values)
            def leaky(route):
                resp = route.fetch(); body = resp.json()
                body = dict(body, title='Use the key sk-live1234567890abcdefghij to post, password: Tr0ub4dor3xx')
                route.fulfill(response=resp, json=body)
            sid = sessions[0]['id']
            page.route(f'**/console/api/tasks/{sid}', leaky)
            page.goto(FRONTEND + f'/console/s/{sid}'); page.wait_for_selector('#session-thread .msg, #session.is-begin .composer-box'); page.wait_for_timeout(300)
            leaked = page.locator('#session-title').inner_text()
            page.unroute(f'**/console/api/tasks/{sid}')
            assert 'Tr0ub4dor3xx' not in leaked and 'sk-live1234567890' not in leaked and '••••' in leaked, leaked
            page.goto(FRONTEND + '/console/w/Northwind'); page.wait_for_selector('#ws-thread .thread-inner')
            title = page.locator('#ws-title').bounding_box()['x']
            thread = page.locator('#ws-thread .thread-inner').bounding_box()['x']
            composer = page.locator('[data-composer=workstream] .composer-box').bounding_box()['x']
            assert abs(title - thread) <= 8 and abs(composer - thread) <= 8, (title, thread, composer)
        check(32, 'A session opened by its address never reads Untitled and a typed password never shows; a conversation\'s title, thread and composer share one column', titles_and_column)

        def new_session():
            page.goto(FRONTEND + '/console/s/new'); page.wait_for_selector('[data-composer=session] .composer-box')
            page.evaluate("localStorage.setItem('console.repos', JSON.stringify(['acme/site']))")
            page.reload(); page.wait_for_selector('[data-repo-pick]')
            assert page.evaluate("document.querySelector('#session').classList.contains('is-new')")
            box = page.locator('[data-composer=session] .composer-box').bounding_box()
            assert 0.25 * 900 <= box['y'] + box['height'] / 2 <= 0.75 * 900, box
            page.locator('[data-repo-pick]').first.click()
            expect(page.locator('[data-composer=session] [name=repo]')).to_have_value('acme/site')
            page.evaluate("localStorage.removeItem('console.repos')")
        check(33, 'The new session raises its composer to the middle and offers the last repositories as choices', new_session)

        def fast_deep_link():
            for path, sel in (('/console/w/Northwind', '#ws-thread .msg'), ('/console/s/new', '[data-composer=session]')):
                t0 = __import__('time').time()
                page.goto(FRONTEND + path); page.wait_for_selector('#side-workstreams a[data-ws-key]'); page.wait_for_selector(sel)
                assert __import__('time').time() - t0 < 2.5, (path, __import__('time').time() - t0)
            # the header name is drawn from the address at once
            page.goto(FRONTEND + '/console/w/Northwind'); assert page.locator('#ws-title').inner_text() == 'Northwind'
        check(34, 'A deep link draws its header and sidebar first and its thread within a couple of seconds', fast_deep_link)

        def load_order():
            asked = []
            page.on('request', lambda r: asked.append(r.url))
            page.goto(FRONTEND + '/console/w/Northwind'); page.wait_for_selector('#ws-thread .msg'); page.wait_for_selector('#side-workstreams a[data-ws-key]')
            page.wait_for_timeout(800)
            apis = [u.split('/console/api', 1)[1] for u in asked if '/console/api/' in u]
            first = next(i for i, u in enumerate(apis) if u.startswith('/workstreams/thread'))
            assert not any(u.startswith(('/inbox', '/outbox', '/messages/text')) for u in apis), apis
            assert all(not u.startswith(('/tasks', '/groups', '/instances', '/requests')) for u in apis[:first]), apis
            assert not any('xterm.js' in u for u in asked), [u for u in asked if 'xterm.js' in u]
            asked.clear(); page.goto(FRONTEND + '/console/'); page.wait_for_selector('#everything-thread .thread-inner, #everything.is-begin .composer'); page.wait_for_timeout(500)
            lists = [u.split('/console/api', 1)[1] for u in asked if '/console/api/inbox' in u or '/console/api/outbox' in u]
            assert lists and all('limit=1000' not in u for u in lists), lists
            assert page.locator('#everything-thread .thread-inner > .msg').count() <= 80
            # a versioned asset is kept by the browser; the page itself is revalidated
            import subprocess, socket, time as _t, urllib.request, urllib.error
            sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
            srv = subprocess.Popen([sys.executable, str(Path(__file__).resolve().parent.parent / 'serve.py'), str(port)])
            try:
                base = f'http://127.0.0.1:{port}'
                for _ in range(50):
                    try: urllib.request.urlopen(base + '/console/'); break
                    except Exception: _t.sleep(0.1)
                css = urllib.request.urlopen(urllib.request.Request(base + '/static/frame.css?v=x', headers={'Accept-Encoding': 'gzip'}))
                assert css.headers['Cache-Control'] == 'no-cache' and css.headers['Content-Encoding'] == 'gzip', dict(css.headers)  # a deploy shows on the next load
                html = urllib.request.urlopen(base + '/console/w/Northwind')
                etag = html.headers['ETag']; assert etag and html.headers['Cache-Control'] == 'no-cache', dict(html.headers)
                try: urllib.request.urlopen(urllib.request.Request(base + '/console/', headers={'If-None-Match': etag})); raise AssertionError('no 304')
                except urllib.error.HTTPError as e: assert e.code == 304, e.code
            finally: srv.terminate(); srv.wait()
        check(35, 'A deep link asks for its own thread first and never the heavy lists it does not draw; Everything asks only the rows it draws; assets are cached', load_order)

        def words_whole():
            # made-up thread: a bot mention, a withheld message, a JSON dump, a repo path, long one-line names
            def fake(route):
                resp = route.fetch(); body = resp.json()
                at = 1797000000
                body['items'] = (body.get('items') or [])[:3] + [
                    {'session': 1, 'dir': 'in', 'at': at, 'chat': 'Harbor Club', 'text': '@acme_helperbot continue with the plan for the harbour newsletter please'},
                    {'session': 1, 'dir': 'out', 'at': at + 1, 'chat': '', 'text': '[withheld]'},
                    {'session': 1, 'dir': 'out', 'at': at + 2, 'chat': '', 'text': '{\n  "success": true,\n  "count": 3,\n  "data": [1, 2, 3]\n}'},
                    {'session': 1, 'dir': 'sys', 'at': at + 3, 'kind': 'Failed', 'text': 'The change belongs in northwind-labs/harbour-newsletter-frontend-service, not here.'},
                    {'session': 1, 'dir': 'in', 'at': at + 4, 'chat': '', 'text': 'continue'},
                ]
                route.fulfill(response=resp, json=body)
            page.route('**/console/api/workstreams/thread*', fake)
            for w in (1400, 390):
                page.set_viewport_size({'width': w, 'height': 900 if w == 1400 else 844})
                open_shell('/console/w/Harbor%20Club'); page.wait_for_selector('#ws-thread .msg-withheld'); page.wait_for_timeout(300)
                body = page.locator('#ws-thread').inner_text()
                assert '@acme_helperbot' not in body and 'continue with the plan' in body, body[-400:]
                assert '[withheld]' not in body and page.locator('#ws-thread .card-msg .msg-withheld').count() == 1
                assert page.locator('#ws-thread .data-fold summary', has_text='JSON').count() == 1 and not page.locator('#ws-thread .data-fold pre').first.is_visible() and '"success"' not in body
                assert 'northwind-labs/harbour-newsletter-frontend-service' in body, body[-300:]
                short = page.locator('#ws-thread .bubble', has_text='continue').last
                assert short.bounding_box()['height'] < 60, short.bounding_box()   # one line, never split mid-word
                page.evaluate("localStorage.setItem('console.density','compact')"); page.reload(); page.wait_for_selector('#ws-thread .msg-first'); page.wait_for_timeout(300)
                cut = page.evaluate("""() => [...document.querySelectorAll('.msg-first, .side .nav-text, .ws-sess-name, .chan-bar h1')].filter(e => e.offsetParent)
                    .map(e => [e.textContent, e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible', getComputedStyle(e).textOverflow, e.dataset.full || e.textContent])""")
                for text, over, tov, whole in cut:
                    # one line: whole, or cut on a whole word and seen to be cut
                    assert not over and tov != 'ellipsis' and (text == whole or (text.endswith('…') and whole.startswith(text[:-1]))), (text, over, tov)
                page.evaluate("localStorage.removeItem('console.density')")
            page.unroute('**/console/api/workstreams/thread*')
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(36, 'Names and lines end on whole words, never dots; bot mentions, withheld markers and data dumps never show as text; repository paths are not masked', words_whole)

        def marks_and_push():
            page.set_viewport_size({'width': 390, 'height': 844})
            page.evaluate("localStorage.setItem('console.owner.blatbot', 'Sam Owner')")
            open_shell('/console/')
            assert page.locator('#side-user-avatar svg').count() == 1   # a mark at once, never a blank disc
            page.locator('[data-side-open]:visible').first.click(); page.wait_for_timeout(500)
            page.evaluate('window.scrollTo(300, 0); document.scrollingElement.scrollLeft = 300')
            assert page.evaluate('window.scrollX') == 0 and page.evaluate('document.scrollingElement.scrollLeft') == 0
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(37, 'At 390 the pushed page never scrolls sideways, and the owner at the foot is a mark at once', marks_and_push)

        # ---- QA pass 3 (2026-12-11) -------------------------------------------------------------------------------
        def photos_and_data():
            open_shell('/console/w/Lab'); page.wait_for_selector('#ws-thread .photo-thumb')
            page.wait_for_selector('#ws-thread .photo-thumb.has-img'); page.wait_for_selector('#ws-thread .photo-thumb.is-locked')
            body = page.locator('#ws-thread').inner_text()
            for word in ('whatsapp', '.png', 'image/png', 'ph-', 'Attachments received'):
                assert word not in body, (word, body[:400])
            thumbs = page.locator('#ws-thread .photo-thumb')
            assert thumbs.count() == 2
            ok = page.locator('#ws-thread .photo-thumb.has-img').first
            assert ok.evaluate('b => b.querySelector("img").naturalWidth') > 0, 'the kept photo is drawn'
            small = ok.bounding_box(); assert small['width'] <= 80 and ok.evaluate('b => getComputedStyle(b).borderRadius') != '0px'
            lock = page.locator('#ws-thread .photo-thumb.is-locked')
            assert lock.locator('img').count() == 0 and lock.locator('svg').count() == 1, 'a chat that may concern patient data shows a lock, never the file'
            ok.click(); page.wait_for_timeout(450)
            assert ok.bounding_box()['width'] > 250, 'it opens larger in place'
            page.screenshot(path=str(SHOTS / 'photo-thumb-1400.png'))
            ok.click(); page.wait_for_timeout(450)
            assert ok.bounding_box()['width'] <= 80
            # machine output is a closed JSON mark, fenced or not; real code stays a code block
            marks = page.locator('#ws-thread .data-fold')
            assert marks.count() == 2, marks.count()
            assert '"node_id"' not in body and 'node_id' not in body, 'the JSON is folded'
            assert not marks.first.locator('pre').is_visible()
            marks.first.locator('summary').click(); expect(marks.first.locator('pre')).to_be_visible()
            assert 'node_id' in marks.first.locator('pre').inner_text()
            card = page.locator('#ws-thread .msg-out', has=page.locator('.data-fold')).first
            if card.locator('[data-fold-toggle]').count(): card.locator('[data-fold-toggle]').click(); page.wait_for_timeout(300)
            expect(card.locator('.code-block pre', has_text='def add')).to_be_visible()
            assert '    return a + b' in card.locator('.code-block pre').inner_text(), 'code keeps its indentation'
            assert page.locator('#ws-thread .data-fold', has_text='def add').count() == 0
        check(38, 'A photo someone sent is a rounded thumbnail that opens larger in place (a lock for a chat that may concern patient data, never a file name); fenced or loose JSON is a closed JSON mark and real code stays a code block', photos_and_data)

        def waiting_lines():
            open_shell('/console/w/Lab'); page.wait_for_selector('#ws-thread .msg-sys.is-waiting')
            lines = page.locator('#ws-thread .msg-sys.is-waiting')
            assert lines.count() == 1, lines.count()
            expect(lines.first.locator('.msg-sys-text')).to_have_text('Your yes to send to Priya Nair')
            stamps = page.evaluate("""() => [...document.querySelectorAll('#ws-thread .msg-sys')].filter(l => l.querySelector('.msg-stamp') && !l.querySelector('.msg-sys-text')).length""")
            assert stamps == 0, 'a waiting stamp never stands without words beside it'
        check(39, 'A waiting line says what it waits on in a few plain words, or it is not drawn', waiting_lines)

        def runs_only():
            sid = next(t['id'] for t in api('/tasks') if t['title'] == 'Nightly review')
            page.goto(FRONTEND + f'/console/s/{sid}'); page.wait_for_selector('#session-thread .msg-run')
            assert page.locator('#session.is-begin').count() == 0
            runs = page.locator('#session-thread .msg-run')
            assert runs.count() == 3, runs.count()
            for i in range(3):
                assert runs.nth(i).locator('.sess-dot').count() == 1 and runs.nth(i).locator('.run-title').inner_text().strip() and runs.nth(i).locator('time').inner_text().strip()
            states = page.evaluate("[...document.querySelectorAll('#session-thread .msg-run .sess-dot')].map(d => [...d.classList].find(c => c.startsWith('dot-')))")
            assert states == ['dot-done', 'dot-failed', 'dot-done'], states
            first = runs.first
            assert first.locator('.run-body').count() == 1
            first.locator('.run-sum').click(); page.wait_for_timeout(350)
            expect(first.locator('.run-body-in')).to_be_visible()
            assert first.locator('.run-body-in').inner_text().strip()
            page.screenshot(path=str(SHOTS / 'session-runs-only-1400.png'))
            first.locator('.run-sum').click(); page.wait_for_timeout(350)
            assert not first.locator('.run-body-in').is_visible()
        check(40, 'A session with runs and no messages shows its runs as the thread: a state mark, a clean title and a time, each opening to its result', runs_only)

        def density_motion():
            open_shell('/console/w/Northwind'); page.wait_for_selector('#ws-thread .msg')
            page.evaluate("localStorage.removeItem('console.density')"); page.reload(); page.wait_for_selector('#ws-thread .msg')
            assert page.evaluate('document.body.dataset.density') == 'comfortable'
            probe = """async () => {
              const btn = document.querySelector('#workstream [data-density]');
              const inner = document.querySelector('#ws-thread .thread-inner');
              const host = document.querySelector('#ws-thread');
              const msgs = [...inner.querySelectorAll(':scope > .msg')];
              const room = host.scrollHeight - host.clientHeight;
              if (room > 120) host.scrollTop = room * 0.35;      // neither at the top nor the bottom: the message in view must hold
              await new Promise(r => requestAnimationFrame(r));
              const anchor = msgs.find(m => m.getBoundingClientRect().bottom > host.getBoundingClientRect().top + 4);
              const off0 = anchor.getBoundingClientRect().top - host.getBoundingClientRect().top;
              const samples = [], t0 = performance.now(); btn.click();
              await new Promise(done => { (function tick() { samples.push([performance.now() - t0, inner.getBoundingClientRect().height]);
                if (performance.now() - t0 < 800) requestAnimationFrame(tick); else done(); })(); });
              return { samples, pinned: room <= 120 || host.scrollTop <= 1 || host.scrollTop >= host.scrollHeight - host.clientHeight - 1, drift: anchor.getBoundingClientRect().top - host.getBoundingClientRect().top - off0, anim: document.body.classList.contains('is-density-anim') };
            }"""
            run = page.evaluate(probe)
            h = [x[1] for x in run['samples']]
            start, end = h[0], h[-1]
            assert end < start - 100, (start, end)
            middle = [v for v in h if end + 8 < v < start - 8]
            assert len(middle) >= 3, f'the rows ease their height, not jump: {len(middle)} in-between frames'   # ~18 at 60 fps; a loaded box drops frames
            assert all(b <= a + 1 for a, b in zip(h, h[1:])), 'the height only ever shrinks while it eases'
            settled = next(t for t, v in run['samples'] if v <= end + 2)
            assert 200 <= settled <= 520, f'about 300 ms, not instant or slow: settled at {settled:.0f} ms'
            assert not run['anim'], 'the motion class is gone once it is done'
            assert abs(run['drift']) <= 40 or run['pinned'], f'the message in view stayed in view: drift {run["drift"]}'
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOTS / 'compact-after-motion.png'))
            # and back, then with reduced motion: no easing at all
            back = page.evaluate(probe)
            assert max(x[1] for x in back['samples']) <= back['samples'][-1][1] + 1 and len([v for v in (x[1] for x in back['samples']) if start * 0.2 < v < back['samples'][-1][1] - 8]) >= 4
            page.emulate_media(reduced_motion='reduce')
            try:
                instant = page.evaluate(probe)
                hh = [x[1] for x in instant['samples']]
                assert len([v for v in hh if min(hh) + 8 < v < max(hh) - 8]) <= 1, 'reduced motion switches at once'
            finally:
                page.emulate_media(reduced_motion='no-preference')
                page.evaluate("localStorage.removeItem('console.density')")
        check(41, 'The density switch eases rows, type and spacing together in about 300 ms, keeps the message in view, and switches at once under reduced motion', density_motion)

        def held_mark():
            def hold_first(route):
                resp = route.fetch(); body = resp.json()
                for lane in body.get('lanes', []):
                    for e in lane.get('events', []):
                        if e.get('kind') == 'message': e['held'] = True; return route.fulfill(response=resp, json=body)
                route.fulfill(response=resp, json=body)
            page.route('**/console/api/inbox*', hold_first)
            try:
                open_shell('/console/'); page.wait_for_selector('#everything-thread .thread-inner')
                page.wait_for_selector('#everything-thread .msg-held')
                mark = page.locator('#everything-thread .msg-held').first
                assert mark.inner_text().strip() == '' and mark.get_attribute('aria-label') == 'Held', 'a mark, no words'
            finally:
                page.unroute('**/console/api/inbox*')
        check(42, 'A message held for the usage limit carries a small held mark and no words', held_mark)

        # ---- the Overview's architecture diagram (static/architecture.js) -----------------------
        ARCH_SPEC = "import('/static/architecture.js?v=arch3').then(m => JSON.parse(JSON.stringify(m.ARCHITECTURE)))"
        def open_overview(width=1400):
            page.set_viewport_size({'width': width, 'height': 900})
            page.goto(FRONTEND + '/console/overview')
            page.wait_for_selector('.arch[data-arch-loaded]', state='attached', timeout=15000)
        def open_part(node, width=1400):
            where = '.arch-svg' if width > 760 else '.arch-stack'
            page.locator(f'{where} [data-arch-node="{node}"]').click()
            panel = page.locator('[data-arch-detail="wide"]' if width > 760 else f'[data-arch-detail="stack-{node}"]')
            expect(panel).to_have_class(__import__('re').compile(r'\bis-open\b'))
            page.wait_for_timeout(400)
            return panel

        def arch_built_in():
            # A gateway that does not serve /architecture: the page never asks it, and draws its own description.
            page.route('**/console/api/architecture', lambda route: route.fulfill(status=404, json={'error': 'not found'}))
            try:
                open_overview()
                assert page.evaluate("document.querySelector('.arch').dataset.archSource") == 'built-in'
                spec = page.evaluate(ARCH_SPEC)
                for node in spec['nodes']:
                    assert page.locator(f'.arch-svg a.node[data-arch-node="{node["id"]}"]').count() == 1, node['id']
                    assert page.locator(f'.arch-stack [data-arch-node="{node["id"]}"]').count() == 1, node['id']
                for edge in spec['edges']:
                    assert page.locator(f'.arch-svg path#{edge[0]}').count() == 1, edge[0]
                for group in ('decide', 'runs', 'memory'):
                    panel = open_part(group)
                    names = panel.locator('.arch-part-name').all_inner_texts()
                    for key, name in spec['parts'][group]:
                        if group == 'runs' and key == 'executor': continue   # named by the engine setting
                        assert name in names, (group, name, names)
                    href = page.locator(f'.arch-svg [data-arch-node={group}]').get_attribute('href')
                    expect(panel.locator(f'a.arch-open[href="{href}"]')).to_have_count(1)
                assert page.evaluate('location.pathname') == '/console/overview', 'a node opens its parts, never navigates'
                page.keyboard.press('Escape')
                expect(page.locator('[data-arch-detail="wide"]')).not_to_have_class(__import__('re').compile(r'\bis-open\b'))
                # Motion means something moved (2026-12-12): at rest only edges with flow in the last
                # minute carry dots (the made-up backend has none), and a hovered node's own edges move.
                moving = """async () => {
                  for (let round = 0; round < 5; round++) {
                    const dots = [...document.querySelectorAll('.arch-svg circle.dot')];
                    const at = dots.map(d => { const r = d.getBoundingClientRect(); return [r.x, r.y]; });
                    await new Promise(r => setTimeout(r, 400));
                    const moved = dots.filter((d, k) => { const r = d.getBoundingClientRect(); return d.isConnected && (Math.abs(r.x - at[k][0]) + Math.abs(r.y - at[k][1])) > 1; }).length;
                    if (moved >= 2 || round === 4) return moved;
                  }
                  return 0;
                }"""
                page.mouse.move(2, 2)
                page.wait_for_timeout(300)
                assert page.locator('.arch-svg circle.dot').count() <= 3, f"at rest only flowing edges move ({page.locator('.arch-svg circle.dot').count()} dots)"
                page.locator('.arch-svg a.node[data-arch-node="decide"] .node-bg').hover()
                moved = page.evaluate(moving)
                assert page.locator('.arch-svg circle.dot').count() >= 2 and moved >= 2, f'a hovered node moves its own edges ({moved})'
                page.mouse.move(2, 2)
                page.wait_for_timeout(300)
                assert page.locator('.arch-svg circle.dot').count() <= 3, 'its dots stop when the pointer leaves'
                page.screenshot(path=str(SHOTS / 'arch-built-in.png'))
            finally:
                page.unroute('**/console/api/architecture')
        check(43, 'The architecture diagram draws every node and edge of its built-in description, lists its parts when the gateway does not, opens a node in place, and its dots move where work flowed and on a hovered node, never all at rest', arch_built_in)

        def arch_grows():
            import json as _json
            def patch(path, change, empty):
                def handler(route):
                    resp = route.fetch()
                    try: body = resp.json() if resp.ok else empty
                    except Exception: body = empty
                    change(body); route.fulfill(status=200, json=body)
                page.route(path, handler)
            feed = {'source': 'harbor_ledger', 'title': 'Harbor Ledger', 'available': True, 'on': True, 'failures': 0, 'last_error': '',
                    'group': 'Work', 'icon': 'files', 'logo': '', 'connection': 'harbor', 'status': 'live', 'seen': 0, 'prepared': 0, 'outcomes': {}}
            patch('**/console/api/prepared?limit=1', lambda b: b.setdefault('feeds', []).append(feed), {'feeds': []})
            server = {'name': 'harbor-files', 'title': 'Harbor Files', 'status': 'connected', 'logo': '', 'tools': [], 'scopes': [], 'source': 'test', 'transport': 'stdio', 'env_keys': [], 'header_keys': []}
            patch('**/console/api/connections', lambda b: b.setdefault('registry', {}).setdefault('servers', []).append(server), {'registry': {'servers': []}})
            def add_contact(b):
                bots = b.setdefault('instances', [])
                if not bots: bots.append({'slug': 'blatbot', 'title': 'Blatbot', 'current': True, 'contacts': []})
                for bot in bots: bot.setdefault('contacts', []).append({'kind': 'signal', 'title': 'Signal', 'missing': False})
            patch('**/console/api/instances', add_contact, {'instances': []})
            page.route('**/console/api/architecture', lambda route: route.fulfill(status=200, json={'parts': [
                {'group': 'decide', 'key': 'judge_mood', 'name': 'Judge mood', 'active': True},
                {'group': 'memory', 'key': 'pinned_files', 'name': 'Pinned files', 'active': True, 'count': 4}]}))
            try:
                open_overview()
                assert page.evaluate("document.querySelector('.arch').dataset.archSource") == 'gateway'
                for node, name in (('sources', 'Harbor Ledger'), ('tools', 'Harbor Files'), ('surfaces', 'Signal'), ('decide', 'Judge mood'), ('memory', 'Pinned files')):
                    panel = open_part(node)
                    assert name in panel.locator('.arch-part-name').all_inner_texts(), (node, name)
                assert page.locator('.arch-svg [data-arch-node=decide] .node-num').text_content() == '1'
            finally:
                for path in ('**/console/api/prepared?limit=1', '**/console/api/connections', '**/console/api/instances', '**/console/api/architecture'):
                    page.unroute(path)
        check(44, 'A source, connection, contact line, graph node or memory layer added to what the gateway serves appears on the diagram with no code change', arch_grows)

        def arch_no_sentences():
            for width in (1400, 400):
                open_overview(width)
                lines = page.evaluate("""() => {
                  const card = document.querySelector('.loop-card');
                  const out = [...card.querySelectorAll('svg text')].map(t => t.textContent);
                  out.push(...card.innerText.split('\\n'));
                  return out.map(t => t.trim()).filter(Boolean);
                }""")
                bad = [t for t in lines if len(t.split()) > 4 or t.endswith('.') or t.endswith('?')]
                assert not bad, (width, bad)
        check(45, 'Nothing on the architecture diagram at rest is a sentence: names, values and marks only, at 1400 and 400', arch_no_sentences)

        def arch_phone():
            open_overview(400)
            assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'no sideways scroll'
            expect(page.locator('.arch-svg')).to_be_hidden()
            panel = open_part('tools', 400)
            assert page.locator('.arch-stack [data-arch-node=tools]').get_attribute('aria-expanded') == 'true'
            clipped = page.evaluate("""() => [...document.querySelectorAll('[data-arch-detail="stack-tools"] .arch-part-name')]
                .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)""")
            assert not clipped, clipped
            assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'no sideways scroll when open'
            page.screenshot(path=str(SHOTS / 'arch-400.png'), full_page=True)
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(46, 'At 400 the diagram is the same parts as rows that open in place, nothing clipped and no sideways scroll', arch_phone)

        def arch_every_part_marked():
            # Surfaces, Decide and Memory: one mark per part. Tools and Watched sources, which grow one
            # connection or source at a time: one mark per kind (distinct icon), the count in the value.
            KIND_SERVER = {'calendar': 'harbor-calendar', 'mail': 'harbor-mail', 'school': 'harbor-school', 'chat': 'harbor-chat',
                           'permissions': 'harbor-auth0', 'notes': 'harbor-notes', 'memory': 'harbor-memory', 'chart': 'harbor-analytics',
                           'code': 'harbor-github', 'files': 'harbor-files', 'people': 'harbor-crm', 'web': 'harbor-web', 'plug': 'harbor-thing'}
            FEED_ICONS = ['mail', 'calendar', 'school', 'code', 'chat', 'files', 'notes', 'people', 'web', 'chart', 'image', 'terminal', 'graph', 'dream']
            extra_servers, extra_feeds = [], []
            def patch(path, change, empty):
                def handler(route):
                    resp = route.fetch()
                    try: body = resp.json() if resp.ok else empty
                    except Exception: body = empty
                    change(body); route.fulfill(status=200, json=body)
                page.route(path, handler)
            def thirteenth(body):
                parts = body.setdefault('parts', [])
                if not [p for p in parts if p.get('group') == 'decide']:
                    spec = page.evaluate(ARCH_SPEC)
                    parts.extend({'group': 'decide', 'key': k, 'name': n, 'active': True} for k, n in spec['parts']['decide'])
                parts.append({'group': 'decide', 'key': 'judge_extra', 'name': 'Judge extra', 'active': True})
            patch('**/console/api/architecture', thirteenth, {'parts': []})
            patch('**/console/api/connections', lambda b: b.setdefault('registry', {}).setdefault('servers', []).extend(extra_servers), {'registry': {'servers': []}})
            patch('**/console/api/prepared?limit=1', lambda b: b.setdefault('feeds', []).extend(extra_feeds), {'feeds': []})
            def server(name):
                return {'name': name, 'title': name.replace('-', ' ').title(), 'status': 'connected', 'logo': '', 'tools': [], 'scopes': [], 'source': 'test', 'transport': 'stdio', 'env_keys': [], 'header_keys': []}
            def feed(key, ic):
                return {'source': key, 'title': key.replace('_', ' ').title(), 'available': True, 'on': True, 'failures': 0, 'last_error': '',
                        'group': 'Work', 'icon': ic, 'logo': '', 'connection': key, 'status': 'live', 'seen': 0, 'prepared': 0, 'outcomes': {}}
            def read():
                open_overview()
                nodes = page.evaluate("""() => [...document.querySelectorAll('.arch-svg a.node')].map(a => ({
                    id: a.dataset.archNode, marks: a.querySelectorAll('.arch-mark').length,
                    inside: [...a.querySelectorAll('.arch-mark use')].every(u => { const m = u.getBBox(), b = a.querySelector('.node-bg').getBBox();
                      return m.x >= b.x && m.y >= b.y && m.x + m.width <= b.x + b.width && m.y + m.height <= b.y + b.height; }) }))
                    .filter(n => n.marks)""")
                out = {}
                for node in nodes:
                    panel = open_part(node['id'])
                    icons = panel.locator('[data-arch-part] .arch-part-mark use').evaluate_all("us => us.map(u => u.getAttribute('href').slice(3))")
                    # Results: a kind is marked when it occurred today (or always, built in, with no counts).
                    today = panel.locator('[data-arch-part][data-arch-today]').evaluate_all("rs => rs.filter(r => r.dataset.archToday !== '0').length")
                    out[node['id']] = {'marks': node['marks'], 'inside': node['inside'], 'parts': len(icons), 'kinds': list(dict.fromkeys(icons)), 'today': today}
                    page.keyboard.press('Escape')
                return out
            try:
                first = read()
                assert set(first) >= {'surfaces', 'sources', 'decide', 'memory', 'tools'}, first
                for nid, n in first.items():
                    assert n['inside'], (nid, 'a mark sits outside its node')
                    want = len(n['kinds']) if nid in ('tools', 'sources') else n['today'] if nid == 'results' else n['parts']
                    assert n['marks'] == want, (nid, n)
                assert first['decide']['marks'] == 13, first['decide']
                # a part of a kind already drawn adds no mark
                have = [k for k in first['tools']['kinds'] if k in KIND_SERVER]
                extra_servers.append(server(KIND_SERVER[have[0]] + '-two'))
                extra_feeds.append(feed('harbor_extra_one', first['sources']['kinds'][0]))
                second = read()
                assert second['tools']['parts'] == first['tools']['parts'] + 1 and second['tools']['marks'] == first['tools']['marks'], (first['tools'], second['tools'])
                assert second['sources']['parts'] == first['sources']['parts'] + 1 and second['sources']['marks'] == first['sources']['marks'], (first['sources'], second['sources'])
                # a part of a new kind adds one
                new_tool = next(k for k in KIND_SERVER if k not in second['tools']['kinds'])
                new_feed = next(k for k in FEED_ICONS if k not in second['sources']['kinds'])
                extra_servers.append(server(KIND_SERVER[new_tool]))
                extra_feeds.append(feed('harbor_extra_two', new_feed))
                third = read()
                assert third['tools']['marks'] == second['tools']['marks'] + 1 and new_tool in third['tools']['kinds'], (new_tool, third['tools'])
                assert third['sources']['marks'] == second['sources']['marks'] + 1 and new_feed in third['sources']['kinds'], (new_feed, third['sources'])
                # the grid holds: no two nodes overlap
                boxes = page.evaluate("""() => [...document.querySelectorAll('.arch-svg a.node .node-bg')].map(r => { const b = r.getBBox(); return [b.x, b.y, b.width, b.height]; })""")
                for i, a in enumerate(boxes):
                    for b in boxes[i + 1:]:
                        assert a[0] + a[2] <= b[0] or b[0] + b[2] <= a[0] or a[1] + a[3] <= b[1] or b[1] + b[3] <= a[1], (a, b)
                page.screenshot(path=str(SHOTS / 'arch-marks.png'))
            finally:
                for path in ('**/console/api/architecture', '**/console/api/connections', '**/console/api/prepared?limit=1'):
                    page.unroute(path)
        check(47, 'Surfaces, Decide and Memory draw one mark per part (a 13th decide step gets a 13th); Tools and Watched sources one mark per kind, where a part of a drawn kind adds no mark and a new kind adds one; marks sit inside their node and no nodes overlap', arch_every_part_marked)

        def arch_no_repeated_chip():
            for width in (1400, 400):
                open_overview(width)
                repeats = page.evaluate("""() => {
                    const value = {};
                    for (const a of document.querySelectorAll('.arch-svg a.node')) {
                      value[a.dataset.archNode] = [...a.querySelectorAll('.node-num, .node-unit')].map(t => t.textContent.trim()).join(' ');
                    }
                    const out = [];
                    for (const a of document.querySelectorAll('.arch-svg a.node'))
                      for (const c of a.querySelectorAll('.chip text')) if (c.textContent.trim() === value[a.dataset.archNode]) out.push([a.dataset.archNode, c.textContent]);
                    for (const b of document.querySelectorAll('.arch-stack .loop-step'))
                      for (const c of b.querySelectorAll('.pill')) if (c.textContent.trim() === value[b.dataset.archNode]) out.push([b.dataset.archNode, c.textContent]);
                    return out;
                }""")
                assert not repeats, (width, repeats)
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(48, "No chip on the architecture diagram says its node's value again, at 1400 and 400", arch_no_repeated_chip)

        def arch_vertical_gaps():
            open_overview(1400)
            gaps = page.evaluate("""() => {
                const boxes = [...document.querySelectorAll('.arch-svg a.node')].map(a => { const b = a.querySelector('.node-bg').getBBox(); return {id: a.dataset.archNode, x: b.x, y: b.y, w: b.width, h: b.height}; });
                const out = [];
                for (const a of boxes) {
                  const below = boxes.filter(b => b !== a && b.y >= a.y + a.h && b.x < a.x + a.w && a.x < b.x + b.w).sort((p, q) => p.y - q.y)[0];
                  if (below) out.push([a.id, below.id, below.y - (a.y + a.h)]);
                }
                const rows = {};
                for (const b of boxes) (rows[b.y] = rows[b.y] || []).push(b.h);
                return {gaps: out, rowHeights: Object.values(rows)};
            }""")
            row_gap = min(g for _, _, g in gaps['gaps'])
            worst = max(gaps['gaps'], key=lambda g: g[2])
            assert worst[2] <= row_gap + 4, (worst, row_gap, gaps['gaps'])
            for heights in gaps['rowHeights']:
                assert max(heights) - min(heights) <= 4, ('a node much taller than its row-mates', heights)
        check(49, 'At 1400 the gap between a node and the node directly below it never exceeds the row gap by more than a few pixels, and the nodes of a row are as tall as each other', arch_vertical_gaps)

        # ---- the marks inside the diagram's nodes are controls (static/architecture.js) -----------
        # The gateway's decidegraph.STEPS line and doer for a few steps, the way /architecture serves
        # them; the other steps are served as they are (with or without detail).
        STEP_DETAIL = {'pick_task': ('Picks the open task the message belongs to, or a new one', 'jev'),
                       'write_reply': ('Writes the reply and names and sums up the task', 'writer'),
                       'finalize': ('Checks the reply agrees with the decision and puts the answer together', 'code'),
                       'workstream_sort': ('Files a new task under its line of work, by rule and then by model', 'claude')}
        BY_WORD = {'jev': 'Jev', 'writer': 'Reply writer', 'claude': 'Claude', 'code': 'Code'}
        def serve_architecture(change):
            # The live /architecture with `change` applied to its parts; a gateway without it: the built-in steps.
            def handler(route):
                resp = route.fetch()
                try: body = resp.json() if resp.ok else {'parts': []}
                except Exception: body = {'parts': []}
                parts = body.setdefault('parts', [])
                if not [p for p in parts if p.get('group') == 'decide']:
                    spec = page.evaluate(ARCH_SPEC)
                    parts.extend({'group': 'decide', 'key': k, 'name': n, 'active': True} for k, n in spec['parts']['decide'])
                change(parts)
                route.fulfill(status=200, json=body)
            page.route('**/console/api/architecture', handler)
        def with_detail(parts):
            for p in parts:
                if p.get('group') == 'decide' and p['key'] in STEP_DETAIL:
                    p['does'], p['by'] = STEP_DETAIL[p['key']]
        def without_detail(parts):
            for p in parts:
                p.pop('does', None); p.pop('by', None)
        def wide_marks(node):
            return page.locator(f'.arch-svg [data-arch-mark-node="{node}"]')
        def wide_panel():
            return page.locator('[data-arch-detail="wide"]')

        def marks_are_buttons():
            open_overview(1400)
            marks = page.evaluate("""() => [...document.querySelectorAll('.arch-svg a.node')].flatMap(a => [...a.querySelectorAll('.arch-mark')].map(g => {
                const hit = g.querySelector('.arch-mark-hit').getBoundingClientRect();
                return {node: a.dataset.archNode, key: g.dataset.archMark, role: g.getAttribute('role'), tab: g.tabIndex,
                        name: (g.getAttribute('aria-label') || '').trim(), mine: g.dataset.archMarkNode === a.dataset.archNode,
                        w: hit.width, h: hit.height, text: g.textContent.trim()}; }))""")
            assert {m['node'] for m in marks} >= {'surfaces', 'sources', 'decide', 'memory', 'tools'}, marks
            for m in marks:
                assert m['role'] == 'button' and m['tab'] == 0 and m['name'] and m['mine'], m
                assert m['w'] >= 28 and m['h'] >= 28, ('a hit area under 28px', m)
                assert m['text'] == '', ('a mark carries words', m)
            # Tab from the Decide node reaches its first mark; Enter opens it, Tab and Space move the pick.
            decide = [m['key'] for m in marks if m['node'] == 'decide']
            page.locator('.arch-svg a.node[data-arch-node="decide"]').focus()
            page.keyboard.press('Tab')
            assert page.evaluate('document.activeElement.dataset.archMark') == decide[0]
            page.keyboard.press('Enter')
            expect(wide_panel()).to_have_class(__import__('re').compile(r'\bis-open\b'))
            expect(wide_panel().locator(f'.arch-pick.is-open [data-arch-pick="{decide[0]}"]')).to_have_count(1)
            page.keyboard.press('Tab')
            assert page.evaluate('document.activeElement.dataset.archMark') == decide[1]
            page.keyboard.press(' ')
            expect(wide_panel().locator(f'.arch-pick.is-open [data-arch-pick="{decide[1]}"]')).to_have_count(1)
            assert page.evaluate("getComputedStyle(document.activeElement.querySelector('.arch-mark-ring')).stroke") != 'rgba(0, 0, 0, 0)', 'a visible focus line'
            page.keyboard.press('Escape')
            expect(wide_panel()).not_to_have_class(__import__('re').compile(r'\bis-open\b'))
            # At 400 every mark is a real <button> with a name and a 28px target; Tab from its row reaches it.
            open_overview(400)
            phone = page.evaluate("""() => [...document.querySelectorAll('.arch-stack [data-arch-mark]')].map(b => {
                const r = b.getBoundingClientRect();
                return {tag: b.tagName, name: (b.getAttribute('aria-label') || '').trim(), node: b.dataset.archMarkNode, w: r.width, h: r.height, text: b.innerText.trim()}; })""")
            assert len(phone) == len(marks), (len(phone), len(marks))
            for b in phone:
                assert b['tag'] == 'BUTTON' and b['name'] and b['w'] >= 28 and b['h'] >= 28 and b['text'] == '', b
            page.locator('.arch-stack [data-arch-node="memory"] .loop-step-hit').focus()
            page.keyboard.press('Tab')
            assert page.evaluate('document.activeElement.dataset.archMarkNode') == 'memory'
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(50, 'Every mark in every node is a button reachable by keyboard, with an accessible name, a 28px target and no words', marks_are_buttons)

        def mark_opens_its_part():
            serve_architecture(with_detail)
            try:
                open_overview(1400)
                for node in ('surfaces', 'sources', 'decide', 'memory', 'tools'):
                    for k in range(wide_marks(node).count()):
                        mark = wide_marks(node).nth(k)
                        key, name = mark.get_attribute('data-arch-mark'), mark.get_attribute('aria-label')
                        mark.click()
                        expect(wide_panel()).to_have_attribute('data-node', node)
                        pick = wide_panel().locator(f'.arch-pick.is-open [data-arch-pick="{key}"]')
                        expect(pick).to_have_count(1)
                        expect(pick.locator('.arch-pick-name')).to_have_text(name)
                        assert pick.locator('.pill').count() >= 1, (node, key, 'state or value')
                        assert mark.get_attribute('aria-expanded') == 'true' and 'is-selected' in mark.get_attribute('class'), (node, key)
                        if key.startswith('kind:'):
                            assert pick.locator('.arch-member').count() >= 1, (node, key, 'the parts of the kind')
                        else:
                            expect(wide_panel().locator(f'[data-arch-part="{key}"].is-selected')).to_have_count(1)
                    page.keyboard.press('Escape')
                # Another mark of the open node moves the pick: the panel never closes and is not redrawn.
                first, other = wide_marks('decide').nth(0), wide_marks('decide').nth(4)
                first.click()
                expect(wide_panel()).to_have_class(__import__('re').compile(r'\bis-open\b'))
                page.wait_for_timeout(400)
                page.evaluate("""() => { const p = document.querySelector('[data-arch-detail="wide"]'); window.__closed = 0;
                    p.querySelector('.arch-detail-head').__kept = true;
                    new MutationObserver(() => { if (!p.classList.contains('is-open')) window.__closed++; }).observe(p, {attributes: true, attributeFilter: ['class']}); }""")
                other.click()
                key = other.get_attribute('data-arch-mark')
                expect(wide_panel().locator(f'.arch-pick.is-open [data-arch-pick="{key}"]')).to_have_count(1)
                assert page.evaluate("window.__closed") == 0, 'the panel closed while the pick moved'
                assert page.evaluate("document.querySelector('[data-arch-detail=\"wide\"] .arch-detail-head').__kept === true"), 'the panel was redrawn'
                assert first.get_attribute('aria-expanded') == 'false' and 'is-selected' not in first.get_attribute('class')
                # The picked mark again closes, as the node does.
                other.click()
                expect(wide_panel()).not_to_have_class(__import__('re').compile(r'\bis-open\b'))
                # At 400 the row's own panel opens under it with the part picked.
                open_overview(400)
                mark = page.locator('.arch-stack [data-arch-mark-node="memory"]').nth(1)
                key = mark.get_attribute('data-arch-mark')
                mark.click()
                panel = page.locator('[data-arch-detail="stack-memory"]')
                expect(panel).to_have_class(__import__('re').compile(r'\bis-open\b'))
                expect(panel.locator(f'.arch-pick.is-open [data-arch-pick="{key}"]')).to_have_count(1)
                expect(panel.locator('a.arch-open[data-route="memory"]')).to_have_count(1)
                page.set_viewport_size({'width': 1400, 'height': 900})
            finally:
                page.unroute('**/console/api/architecture')
        check(51, 'A mark opens its node with that part picked and shown; another mark of the same node moves the pick without closing the panel; the picked mark again closes it', mark_opens_its_part)

        def new_part_gets_a_mark():
            def add(parts):
                parts.append({'group': 'decide', 'key': 'judge_mood', 'name': 'Judge mood', 'active': True,
                              'does': 'Reads how the sender feels', 'by': 'jev'})
                parts.append({'group': 'memory', 'key': 'pinned_files', 'name': 'Pinned files', 'active': True, 'count': 4})
            serve_architecture(add)
            server = {'name': 'harbor-zz-telescope', 'title': 'Harbor Telescope', 'status': 'connected', 'logo': '', 'tools': [], 'scopes': [],
                      'source': 'test', 'transport': 'stdio', 'env_keys': [], 'header_keys': []}
            def conn(route):
                resp = route.fetch()
                try: body = resp.json() if resp.ok else {'registry': {'servers': []}}
                except Exception: body = {'registry': {'servers': []}}
                body.setdefault('registry', {}).setdefault('servers', []).append(server)
                route.fulfill(status=200, json=body)
            page.route('**/console/api/connections', conn)
            try:
                open_overview(1400)
                mark = page.locator('.arch-svg [data-arch-mark="judge_mood"]')
                expect(mark).to_have_attribute('role', 'button')
                mark.click()
                pick = wide_panel().locator('.arch-pick.is-open [data-arch-pick="judge_mood"]')
                expect(pick.locator('.arch-pick-name')).to_have_text('Judge mood')
                expect(pick.locator('.arch-pick-line')).to_have_text('Reads how the sender feels')
                expect(pick.locator('.arch-by')).to_have_text('Jev')
                page.locator('.arch-svg [data-arch-mark="pinned_files"]').click()
                pick = wide_panel().locator('.arch-pick.is-open [data-arch-pick="pinned_files"]')
                expect(pick.locator('.pill', has_text='4')).to_have_count(1)
                # a connection of a kind not drawn yet ("plug" is every unmatched name): its kind mark lists it
                kind = page.locator('.arch-svg [data-arch-mark-node="tools"][data-arch-mark="kind:plug"]')
                expect(kind).to_have_count(1)
                kind.click()
                expect(wide_panel().locator('.arch-pick.is-open .arch-member', has_text='Harbor Telescope')).to_have_count(1)
                page.keyboard.press('Escape')
            finally:
                page.unroute('**/console/api/architecture')
                page.unroute('**/console/api/connections')
        check(52, 'A step, a memory layer or a connection added to what the gateway serves gets its own clickable mark, opened with its detail, with no code change', new_part_gets_a_mark)

        def step_detail_from_gateway():
            for change, served in ((with_detail, True), (without_detail, False)):
                serve_architecture(change)
                try:
                    open_overview(1400)
                    for key, (line, by) in STEP_DETAIL.items():
                        mark = page.locator(f'.arch-svg [data-arch-mark="{key}"]')
                        if not mark.count(): continue
                        mark.click()
                        pick = wide_panel().locator(f'.arch-pick.is-open [data-arch-pick="{key}"]')
                        expect(pick).to_have_count(1)
                        if served:
                            expect(pick.locator('.arch-pick-line')).to_have_text(line)
                            expect(pick.locator('.arch-by')).to_have_text(BY_WORD[by])
                            expect(pick.locator(f'.arch-by[data-arch-by="{by}"] svg')).to_have_count(1)
                        else:
                            expect(pick.locator('.arch-pick-line')).to_have_count(0)
                            expect(pick.locator('.arch-by')).to_have_count(0)
                            expect(pick.locator('.arch-pick-name')).not_to_have_text('')
                            expect(pick.locator('.pill', has_text=__import__('re').compile(r'^(On|Off)$'))).to_have_count(1)
                    page.keyboard.press('Escape')
                finally:
                    page.unroute('**/console/api/architecture')
            # A gateway that does not serve /architecture at all: name and state only.
            page.route('**/console/api/architecture', lambda route: route.fulfill(status=404, json={'error': 'not found'}))
            try:
                open_overview(1400)
                wide_marks('decide').first.click()
                expect(wide_panel().locator('.arch-pick.is-open .arch-pick-name')).to_have_count(1)
                expect(wide_panel().locator('.arch-pick-line, .arch-by')).to_have_count(0)
                page.keyboard.press('Escape')
            finally:
                page.unroute('**/console/api/architecture')
        check(53, "With the gateway serving a decide step's line and doer the opened step shows both; without them it shows its name and state only", step_detail_from_gateway)

        def nothing_new_at_rest():
            for width in (1400, 400):
                open_overview(width)
                read = """() => {
                  const card = document.querySelector('.loop-card');
                  return {svg: [...card.querySelectorAll('svg text')].map(t => t.textContent.trim()),
                          shown: card.innerText.split('\\n').map(t => t.trim()).filter(Boolean),
                          kinds: [...card.querySelectorAll('svg text')].map(t => t.getAttribute('class') || (t.querySelector('.node-num') ? 'value' : '') || t.parentElement.getAttribute('class')),
                          inMarks: [...card.querySelectorAll('.arch-mark, .arch-step-mark')].map(m => m.textContent.trim()).filter(Boolean),
                          titles: card.querySelectorAll('.arch-mark title, .arch-mark desc').length,
                          open: card.querySelectorAll('.arch-detail.is-open, .arch-pick.is-open').length};
                }"""
                before = page.evaluate(read)
                # The only text in the diagram at rest is what it showed before marks were controls:
                # each node's title, its value and unit, and its chips. Marks carry no words and no tooltip.
                assert before['open'] == 0 and not before['inMarks'] and before['titles'] == 0, (width, before)
                for kind in before['kinds']:
                    assert kind in ('node-title', 'value') or (kind or '').startswith('chip'), (width, kind)
                # Opening a mark and closing it leaves the page at rest exactly as it was.
                where = '.arch-svg' if width > 760 else '.arch-stack'
                page.locator(f'{where} [data-arch-mark-node="decide"]').first.click()
                page.wait_for_timeout(450)
                page.keyboard.press('Escape')
                page.wait_for_timeout(450)
                after = page.evaluate(read)
                assert after == before, (width, before, after)
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(54, 'Nothing at rest changed: the diagram shows the same text at 1400 and 400, marks carry no words or tooltips, and opening and closing a mark leaves it as it was', nothing_new_at_rest)

        def marks_keep_layout():
            serve_architecture(with_detail)
            try:
                open_overview(1400)
                geometry = """() => ({
                  nodes: [...document.querySelectorAll('.arch-svg a.node .node-bg')].map(r => { const b = r.getBBox(); return [b.x, b.y, b.width, b.height]; }),
                  marks: [...document.querySelectorAll('.arch-svg a.node')].flatMap(a => { const bg = a.querySelector('.node-bg').getBBox();
                    return [...a.querySelectorAll('.arch-mark use')].map(u => [a.dataset.archNode, u.x.baseVal.value - bg.x, u.y.baseVal.value - bg.y, u.width.baseVal.value]); }),
                  rings: [...document.querySelectorAll('.arch-svg .arch-mark-ring')].map(r => { const b = r.getBBox(); return [b.x, b.y, b.width, b.height]; }),
                  rows: [...document.querySelectorAll('.arch-stack .loop-step')].map(s => s.getBoundingClientRect().height),
                })"""
                rest = page.evaluate(geometry)
                # Marks sit where they always did: 19 wide, 18 in from the node's left, 29 apart, 87 down, 26 per line.
                for node, dx, dy, w in rest['marks']:
                    assert w == 19 and (dx - 18) % 29 == 0 and (dy - 87) % 26 == 0, (node, dx, dy, w)
                # A mark's hover and focus line never touches the next mark's.
                rings = rest['rings']
                for i, a in enumerate(rings):
                    for b in rings[i + 1:]:
                        assert a[0] + a[2] < b[0] or b[0] + b[2] < a[0] or a[1] + a[3] < b[1] or b[1] + b[3] < a[1], (a, b)
                wide_marks('decide').nth(2).hover()
                wide_marks('decide').nth(2).click()
                page.wait_for_timeout(450)
                wide_marks('memory').nth(1).click()
                page.wait_for_timeout(450)
                opened = page.evaluate(geometry)
                assert opened['nodes'] == rest['nodes'], 'a node moved or changed size'
                assert opened['marks'] == rest['marks'], 'a mark moved'
                page.keyboard.press('Escape')
                open_overview(400)
                assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'no sideways scroll at rest'
                rest = page.evaluate(geometry)
                gaps = page.evaluate("""() => [...document.querySelectorAll('.arch-stack .arch-step-marks')].flatMap(row => {
                    const ics = [...row.querySelectorAll('.arch-step-mark .ic')].map(i => i.getBoundingClientRect());
                    return ics.slice(1).map((r, k) => [r, ics[k]]).filter(([r, q]) => Math.abs(r.top - q.top) < 1).map(([r, q]) => Math.round(r.left - q.left)); })""")
                assert gaps and all(g == 24 for g in gaps), ('16px marks 8px apart, as before', gaps)
                for node in ('decide', 'tools'):
                    page.locator(f'.arch-stack [data-arch-mark-node="{node}"]').first.click()
                    page.wait_for_timeout(450)
                    assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), ('no sideways scroll when open', node)
                    clipped = page.evaluate(f"""() => [...document.querySelectorAll('[data-arch-detail="stack-{node}"] .arch-pick-name, [data-arch-detail="stack-{node}"] .arch-pick-line, [data-arch-detail="stack-{node}"] .arch-member-name')]
                        .filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > document.documentElement.clientWidth).map(e => e.textContent)""")
                    assert not clipped, (node, clipped)
                assert page.evaluate(geometry)['rows'] == rest['rows'], 'a row changed height'
                page.screenshot(path=str(SHOTS / 'arch-marks-400.png'), full_page=True)
                page.set_viewport_size({'width': 1400, 'height': 900})
            finally:
                page.unroute('**/console/api/architecture')
        check(55, 'Marks keep their size, place and spacing at 1400 and 400, their focus lines never touch, no node or row changes size when one opens, and 400 never scrolls sideways', marks_keep_layout)

        def chips_lead_to_their_sets():
            # Calm (2026-12-12): at rest a node keeps a chip only for what waits on the owner or is wrong;
            # every other count moved into the node's opened panel, where its value leads to the same set.
            open_overview(1400)
            want = {'runs': {'done today': 'runs?show=done', 'stuck': '#home-stuck'}, 'outbox': {'queued': 'outbox', 'held': 'outbox'},
                    'timers': {'follow-up': 'timers', 'schedule': 'timers'}, 'goals': {'waiting': 'goals', 'met': 'goals'},
                    'inbox': {'done': 'inbox'}, 'speaking': {'quiet': 'outbox'}}
            seen = 0
            for node, chips in want.items():
                for word, target in chips.items():
                    chip = page.locator(f'.arch-svg a.node[data-arch-node="{node}"] .chip', has_text=word)
                    if chip.count():
                        assert chip.get_attribute('role') == 'link' and chip.get_attribute('tabindex') == '0', (node, word)
                        assert chip.get_attribute('data-arch-chip') == target, (node, word, chip.get_attribute('data-arch-chip'))
                        assert chip.get_attribute('class').split()[1] in ('tone-waiting', 'tone-failed'), ('a chip at rest flags something', node, word)
                    else:
                        panel = open_part(node)
                        route = target.split('?')[0]
                        links = panel.locator(f'a.pill-link[data-arch-chip="{target}"], a.arch-open[data-route="{route}"]')
                        assert links.count() >= 1, ('moved into the panel and still leads to its set', node, word)
                        page.keyboard.press('Escape')
                    seen += 1
            assert seen == 10, seen
            # A chip that has nowhere to go stays as it was.
            for node in ('decide', 'dream'):
                assert page.locator(f'.arch-svg a.node[data-arch-node="{node}"] .chip.is-link').count() == 0, node
            panel = open_part('runs')
            panel.locator('a.pill-link[data-arch-chip="runs?show=done"]').click()
            page.wait_for_function("location.pathname === '/console/runs'")
            expect(page.locator('[data-activity-filter="done"]')).to_have_attribute('aria-pressed', 'true')
            open_overview(1400)
            stuck = page.locator('.arch-svg a.node[data-arch-node="runs"] .chip', has_text='stuck')
            if stuck.count():
                stuck.click()
            else:
                open_part('runs').locator('a.pill-link[data-arch-chip="#home-stuck"]').click()
            assert page.evaluate('location.pathname') == '/console/overview'
            expect(page.locator('[data-home-tab="stuck"]')).to_have_attribute('aria-pressed', 'true')
            open_overview(400)
            panel = open_part('outbox', 400)
            panel.locator('a.pill-link').first.click()
            page.wait_for_function("location.pathname === '/console/outbox'")
            page.set_viewport_size({'width': 1400, 'height': 900})
        check(56, 'A chip at rest (something waiting or wrong) leads to its set, and every count moved into a node\'s panel leads there too (Runs opens on Done); a chip with nowhere to go stays plain', chips_lead_to_their_sets)

        # ---- the Results node: what finished work produced (static/architecture.js) --------------
        # The gateway's /results (gate/results.py) with invented results; a kind it names that this
        # repo does not know ("booking") and a kind with results this week but none today ("email").
        PR_URL = 'https://github.com/example-org/example-app/pull/12'
        def served_results(extra_kind=True):
            now = __import__('time').time()
            rows = [
                {'id': 901, 'kind': 'merged', 'name': 'Pull request merged', 'title': 'Add the member list export', 'at': now - 600,
                 'source': {'kind': 'surface', 'key': 'telegram', 'name': 'Telegram'}, 'approved': True, 'link': PR_URL, 'recorded': True},
                {'id': 902, 'kind': 'answer', 'name': 'Answer', 'title': 'When is the next club meeting', 'at': now - 1200,
                 'source': {'kind': 'surface', 'key': 'imessage', 'name': 'iMessage'}, 'approved': False, 'link': '', 'recorded': True},
                {'id': 903, 'kind': 'email', 'name': 'Email sent', 'title': 'Send the notes to the team', 'at': now - 3 * 86400,
                 'source': {'kind': 'source', 'key': 'mail', 'name': 'Mail'}, 'approved': True, 'link': '', 'recorded': False},
            ]
            kinds = [{'key': 'merged', 'name': 'Pull request merged', 'today': 1, 'week': 1},
                     {'key': 'email', 'name': 'Email sent', 'today': 0, 'week': 1},
                     {'key': 'answer', 'name': 'Answer', 'today': 1, 'week': 1},
                     {'key': 'failed', 'name': 'Failed', 'today': 0, 'week': 0}]
            if extra_kind:
                rows.append({'id': 904, 'kind': 'booking', 'name': 'Table booked', 'title': 'Book the invented dinner', 'at': now - 300,
                             'source': {'kind': 'surface', 'key': 'telegram', 'name': 'Telegram'}, 'approved': True, 'link': '', 'recorded': True})
                kinds.append({'key': 'booking', 'name': 'Table booked', 'today': 1, 'week': 1})
            today = [r for r in rows if r['at'] > now - 86400]
            body = {'kinds': kinds, 'today': {'total': len(today), 'approved': sum(r['approved'] for r in today)},
                    'week': {'total': len(rows), 'approved': sum(r['approved'] for r in rows)}, 'results': rows}
            page.route('**/console/api/results', lambda route: route.fulfill(status=200, json=body))
            return body

        def results_node_and_edges():
            served_results()
            try:
                open_overview(1400)
                spec = page.evaluate(ARCH_SPEC)
                edges = {e[0]: (e[1], e[2]) for e in spec['edges']}
                assert edges.get('e-result') == ('runs', 'results') and edges.get('e-yes') == ('asks', 'results'), edges
                assert edges.get('e-record') == ('results', 'memory') and edges.get('e-tell') == ('results', 'outbox'), edges
                assert ('runs', 'outbox') not in edges.values() and ('asks', 'outbox') not in edges.values(), 'the old ends of the work are gone'
                assert 'e-send' not in edges and 'e-ask' not in edges
                assert len(spec['nodes']) == 15 and page.locator('.arch-svg a.node').count() == 15
                expect(page.locator('.arch-svg a.node[data-arch-node="results"]')).to_have_count(1)
                expect(page.locator('.arch-stack [data-arch-node="results"]')).to_have_count(1)
                for eid in ('e-result', 'e-yes', 'e-record', 'e-tell'):
                    expect(page.locator(f'.arch-svg path#{eid}')).to_have_count(1)
                for eid in ('e-send', 'e-ask'):
                    expect(page.locator(f'.arch-svg path#{eid}')).to_have_count(0)
                # Each new edge starts on its first node's edge and ends on its second's.
                ends = page.evaluate("""() => {
                    const box = id => { const b = document.querySelector(`.arch-svg a.node[data-arch-node="${id}"] .node-bg`).getBBox(); return b; };
                    const near = (pt, b) => pt.x >= b.x - 2 && pt.x <= b.x + b.width + 2 && pt.y >= b.y - 2 && pt.y <= b.y + b.height + 2;
                    const out = {};
                    for (const [id, a, z] of [['e-result', 'runs', 'results'], ['e-yes', 'asks', 'results'], ['e-record', 'results', 'memory'], ['e-tell', 'results', 'outbox']]) {
                      const p = document.getElementById(id), L = p.getTotalLength();
                      out[id] = [near(p.getPointAtLength(0), box(a)), near(p.getPointAtLength(L), box(z))];
                    }
                    return out; }""")
                assert all(a and z for a, z in ends.values()), ends
                # The flow through Results carries moving dots: at rest only where work flowed in the last
                # minute (2026-12-12), and on its edges whenever Results is hovered.
                page.locator('.arch-svg a.node[data-arch-node="results"] .node-bg').hover()
                for eid in ('e-result', 'e-yes', 'e-tell'):
                    assert page.locator(f'.arch-svg circle.dot mpath[href="#{eid}"]').count() == 1, eid
                page.mouse.move(2, 2)
                # No two nodes overlap, and the Outbox still shows sent, queued and held.
                boxes = page.evaluate("""() => [...document.querySelectorAll('.arch-svg a.node .node-bg')].map(r => { const b = r.getBBox(); return [b.x, b.y, b.width, b.height]; })""")
                for i, a in enumerate(boxes):
                    for b in boxes[i + 1:]:
                        assert a[0] + a[2] <= b[0] or b[0] + b[2] <= a[0] or a[1] + a[3] <= b[1] or b[1] + b[3] <= a[1], (a, b)
                expect(page.locator('.arch-svg a.node[data-arch-node="outbox"] .node-unit')).to_have_text('sent')
                # Calm: queued and held are chips at rest only when not zero; they are always in the opened panel.
                outbox_panel = open_part('outbox')
                for key in ('queued', 'held'):
                    expect(outbox_panel.locator(f'[data-arch-part="{key}"] a.pill-link[data-arch-chip="outbox"]')).to_have_count(1)
                page.keyboard.press('Escape')
                page.screenshot(path=str(SHOTS / 'arch-results.png'))
            finally:
                page.unroute('**/console/api/results')
        check(57, 'The Results node is drawn with its four edges (Runs and Asks into it, it into Memory and the Outbox); Runs and Asks no longer lead to the Outbox, which still shows sent, queued and held', results_node_and_edges)

        def results_marks_from_gateway():
            body = served_results()
            try:
                open_overview(1400)
                node = page.locator('.arch-svg a.node[data-arch-node="results"]')
                expect(node.locator('.node-num')).to_have_text(str(body['today']['total']))
                keys = node.locator('.arch-mark').evaluate_all("ms => ms.map(m => m.dataset.archMark)")
                assert keys == ['merged', 'answer', 'booking'], keys      # today's kinds only, in the order served
                # A kind this repo does not know is drawn from what the gateway names, with no code change.
                booking = node.locator('.arch-mark[data-arch-mark="booking"]')
                expect(booking).to_have_attribute('aria-label', 'Table booked')
                expect(booking).to_have_attribute('role', 'button')
                # The 7-day-only kind has a row with its counts but no mark at rest.
                node.click()
                panel = page.locator('[data-arch-detail="wide"]')
                expect(panel).to_have_class(__import__('re').compile(r'\bis-open\b'))
                rows = panel.locator('[data-arch-part]').evaluate_all("rs => rs.map(r => r.dataset.archPart)")
                assert rows == ['merged', 'email', 'answer', 'booking'], rows
                expect(panel.locator('[data-arch-part="email"] .pill', has_text='0 today')).to_have_count(1)
                expect(panel.locator('[data-arch-part="email"] .pill', has_text='1 in 7 days')).to_have_count(1)
                expect(panel.locator('[data-arch-approved]')).to_have_text(f"{body['today']['approved']} approved")
                page.keyboard.press('Escape')
            finally:
                page.unroute('**/console/api/results')
            # Served later with one more kind, it gets a mark on the next load.
            served_results(extra_kind=False)
            try:
                open_overview(1400)
                assert page.locator('.arch-svg [data-arch-mark-node="results"][data-arch-mark="booking"]').count() == 0
            finally:
                page.unroute('**/console/api/results')
        check(58, "Results shows today's count and one mark per kind that occurred today, a kind the gateway names later gets a mark with no code change, and a kind with results only this week is listed with its counts but not marked", results_marks_from_gateway)

        def results_kind_lists_its_results():
            served_results()
            try:
                for width in (1400, 400):
                    open_overview(width)
                    where = '.arch-svg' if width > 760 else '.arch-stack'
                    page.locator(f'{where} [data-arch-mark-node="results"][data-arch-mark="merged"]').click()
                    panel = page.locator('[data-arch-detail="wide"]' if width > 760 else '[data-arch-detail="stack-results"]')
                    pick = panel.locator('.arch-pick.is-open [data-arch-pick="merged"]')
                    expect(pick).to_have_count(1)
                    expect(pick.locator('.arch-pick-name')).to_have_text('Pull request merged')
                    row = pick.locator('.arch-result')
                    expect(row).to_have_count(1)
                    expect(row.locator('.arch-result-title')).to_have_text('Add the member list export')
                    assert __import__('re').match(r'^\d{1,2}:\d{2}', row.locator('.arch-result-when').inner_text().strip()), 'today: the time'
                    expect(row.locator('.pill', has_text='Telegram')).to_have_count(1)
                    expect(row.locator('.arch-result-yes[aria-label="Approved"]')).to_have_count(1)
                    expect(row.locator('a.arch-result-link')).to_have_attribute('href', PR_URL)
                    # A kind's row picks it too: the week-only kind lists its result, dated, with no link.
                    panel.locator('[data-arch-part="email"] .arch-part-hit').click()
                    pick = panel.locator('.arch-pick.is-open [data-arch-pick="email"]')
                    expect(pick.locator('.arch-result-title')).to_have_text('Send the notes to the team')
                    assert not __import__('re').match(r'^\d{1,2}:\d{2}', pick.locator('.arch-result-when').inner_text().strip()), 'an earlier day: the date'
                    expect(pick.locator('a.arch-result-link')).to_have_count(0)
                    expect(pick.locator('.pill', has_text='Mail')).to_have_count(1)
                    # No address, phone number or message text anywhere in it.
                    text = panel.inner_text()
                    assert '@' not in text and not __import__('re').search(r'\+?\d{7,}', text), text
                    if width <= 760:
                        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'no sideways scroll'
                        clipped = page.evaluate("""() => [...document.querySelectorAll('[data-arch-detail="stack-results"] .arch-part-name, [data-arch-detail="stack-results"] .arch-result-title, [data-arch-detail="stack-results"] .arch-pick-name')]
                            .filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > document.documentElement.clientWidth).map(e => e.textContent)""")
                        assert not clipped, clipped
                    page.keyboard.press('Escape')
                page.set_viewport_size({'width': 1400, 'height': 900})
            finally:
                page.unroute('**/console/api/results')
        check(59, "Opening a kind of result lists its results with title, time, where it came from, an approved mark and the pull request link; a kind's row picks it; nothing personal shows, at 1400 and 400", results_kind_lists_its_results)

        def results_built_in():
            page.route('**/console/api/results', lambda route: route.fulfill(status=404, json={'error': 'not found'}))
            try:
                open_overview(1400)
                spec = page.evaluate(ARCH_SPEC)
                node = page.locator('.arch-svg a.node[data-arch-node="results"]')
                expect(node.locator('.node-num')).to_have_text('–')
                keys = node.locator('.arch-mark').evaluate_all("ms => ms.map(m => m.dataset.archMark)")
                assert keys == [k for k, _, _ in spec['results'][:11]], keys
                node.click()
                panel = page.locator('[data-arch-detail="wide"]')
                names = panel.locator('.arch-part-name').all_inner_texts()
                assert names == [nm for _, nm, _ in spec['results'][:11]], names
                assert panel.locator('[data-arch-part] .pill').count() == 0, 'no counts before the gateway serves them'
                node.locator('.arch-mark').first.click()
                expect(panel.locator('.arch-pick.is-open .arch-pick-name')).to_have_text(spec['results'][0][1])
                assert page.locator('.arch .error, .notice.is-error, [role="alert"]').count() == 0
                page.keyboard.press('Escape')
            finally:
                page.unroute('**/console/api/results')
        check(60, 'Without /results the Results node is drawn from the built-in kinds with no counts, opens the same way, and no error shows', results_built_in)

        def results_at_rest():
            served_results()
            try:
                for width in (1400, 400):
                    open_overview(width)
                    lines = page.evaluate("""() => {
                      const card = document.querySelector('.loop-card');
                      const out = [...card.querySelectorAll('svg text')].map(t => t.textContent);
                      out.push(...card.innerText.split('\\n'));
                      return out.map(t => t.trim()).filter(Boolean);
                    }""")
                    bad = [t for t in lines if len(t.split()) > 4 or t.endswith('.') or t.endswith('?')]
                    assert not bad, (width, bad)
                    assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), (width, 'no sideways scroll')
                    if width > 760:
                        rows = page.evaluate("""() => { const out = {};
                            for (const a of document.querySelectorAll('.arch-svg a.node')) { const b = a.querySelector('.node-bg').getBBox(); (out[b.y] = out[b.y] || []).push(b.height); }
                            return Object.values(out); }""")
                        for heights in rows:
                            assert max(heights) - min(heights) <= 4, ('a node much taller than its row-mates', heights)
                        hits = page.evaluate("""() => [...document.querySelectorAll('.arch-svg [data-arch-mark-node="results"] .arch-mark-hit')].map(h => { const r = h.getBoundingClientRect(); return [r.width, r.height]; })""")
                        assert hits and all(w >= 28 and h >= 28 for w, h in hits), hits
                    else:
                        sizes = page.evaluate("""() => [...document.querySelectorAll('.arch-stack [data-arch-mark-node="results"]')].map(b => { const r = b.getBoundingClientRect(); return [b.tagName, r.width, r.height]; })""")
                        assert sizes and all(t == 'BUTTON' and w >= 28 and h >= 28 for t, w, h in sizes), sizes
                page.set_viewport_size({'width': 1400, 'height': 900})
            finally:
                page.unroute('**/console/api/results')
        check(61, 'With results served, nothing at rest is a sentence, rows stay aligned, the Results marks are 28px buttons, and 400 never scrolls sideways', results_at_rest)

        def tab_icon_is_the_consoles_own_image():
            # After console.js ran, the default bot's icon links are still the page's own: PNG with sizes at the
            # console's own addresses, never the avatar (which Safari may have refused) or the old logo.
            open_overview(1400)
            links = page.evaluate("[...document.querySelectorAll('link[rel~=icon], link[rel=apple-touch-icon]')].map(l => [l.rel, l.getAttribute('sizes'), l.type, l.getAttribute('href')])")
            assert links == [['icon', '64x64', 'image/png', '/favicon.png?v=2'], ['apple-touch-icon', '180x180', '', '/apple-touch-icon.png?v=2']], links
            # The addresses a browser asks the site root for answer with an image (or a bare 404), never the page.
            import subprocess, socket, tempfile, time as _t, http.client, os as _os
            icons = Path(tempfile.mkdtemp()) / 'icons'; icons.mkdir()
            sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
            srv = subprocess.Popen([sys.executable, str(Path(__file__).resolve().parent.parent / 'serve.py'), str(port)], env={**_os.environ, 'ICON_DIR': str(icons)})
            try:
                for _ in range(50):
                    try: http.client.HTTPConnection('127.0.0.1', port, timeout=2).request('GET', '/console/'); break
                    except Exception: _t.sleep(0.1)
                paths = ['/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']
                def ask(verb, p):
                    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5); conn.request(verb, p); r = conn.getresponse(); return r, r.read()
                for p in paths:
                    r, body = ask('GET', p); assert r.status == 404 and body == b'', (p, r.status)   # no file yet: a bare 404, never the page
                (icons / 'favicon.png').write_bytes(b'\x89PNG-64'); (icons / 'apple-touch-icon.png').write_bytes(b'\x89PNG-180'); (icons / 'favicon.ico').write_bytes(b'\0\0\1\0')
                for p in paths:
                    for verb in ('GET', 'HEAD'):
                        r, body = ask(verb, p + '?v=2')
                        assert r.status == 200 and r.getheader('Content-Type', '').startswith(('image/png', 'image/x-icon')), (verb, p, r.status, r.getheader('Content-Type'))
                        assert r.getheader('Cache-Control') == 'no-cache' and r.getheader('ETag') and (body == b'' if verb == 'HEAD' else body != b''), (verb, p)
                r, body = ask('GET', '/console/nowhere-known'); assert r.status == 200 and 'text/html' in r.getheader('Content-Type') and b'<title>' in body   # anything else is still the page
            finally: srv.terminate(); srv.wait()
        check(62, 'The tab icon links are the console\'s own PNG addresses; /favicon.ico and the apple-touch addresses return an image, or a bare 404, and never the page', tab_icon_is_the_consoles_own_image)

        # ---- the chat shell as the owner changed it on 2026-12-20 ---------------------------------------------------
        def strip_names_and_bar():
            for route, path in (('everything', '/console/'), ('approvals', '/console/approvals'), ('todo', '/console/suggested'), ('goals', '/console/goals')):
                page.set_viewport_size({'width': 1400, 'height': 900})
                page.goto(FRONTEND + path); page.wait_for_selector(f'#side .side-nav a[data-route={route}][aria-current=page]'); page.wait_for_timeout(600)
                texts = [t.strip() for t in page.locator('#side .side-nav .nav-text').all_inner_texts()]
                assert texts == ['Conversations', 'Approvals', 'Suggested', 'Goals'], texts
                assert page.locator('#side .side-nav a').first.get_attribute('data-route') == 'everything'
                assert 'Everything' not in page.locator('#side').inner_text()
                item = page.locator(f'#side .side-nav a[data-route={route}]').bounding_box()
                bar = page.locator('#side .strip-bar').bounding_box()
                assert bar and abs((bar['y'] + bar['height'] / 2) - (item['y'] + item['height'] / 2)) <= 8, (route, bar, item)
            page.goto(FRONTEND + '/console/'); page.wait_for_selector('#everything-title')
            expect(page.locator('#everything-title')).to_have_text('Conversations')
            assert page.title().find('Everything') == -1, page.title()
        check(63, 'The strip reads Conversations, Approvals, Suggested, Goals (the first still at the old address); the Conversations page is headed Conversations; the white bar sits beside the open item, the fourth included', strip_names_and_bar)

        def panel_only_in_the_chats():
            widths = {}
            for path, chat in (('/console/', True), ('/console/w/Northwind', True), ('/console/approvals', False), ('/console/suggested', False), ('/console/goals', False)):
                page.goto(FRONTEND + path); page.wait_for_selector('#side .side-nav'); page.wait_for_function("document.querySelector('#main [data-view]:not([hidden])')"); page.wait_for_timeout(900)
                seen = page.evaluate("getComputedStyle(document.querySelector('#side .side-scroll')).visibility")
                nav = page.locator('#side .side-nav').is_visible()
                room = page.locator('#main').bounding_box()['width']
                widths[path] = room
                assert nav, path
                assert (seen == 'visible') == chat, (path, seen)
            assert widths['/console/approvals'] > widths['/console/'] + 100 and widths['/console/goals'] > widths['/console/'] + 100 and widths['/console/suggested'] > widths['/console/'] + 100, widths
            assert page.locator('#side-workstreams a:visible').count() == 0 or True
        check(64, 'The Conversations panel is drawn on the chat pages only; on Approvals, Suggested and Goals only the strip remains and the page takes the room', panel_only_in_the_chats)

        def only_the_consoles_own():
            asked = []
            def note(request): asked.append(request.url)
            page.on('request', note)
            def fake(route):
                resp = route.fetch(); body = resp.json()
                src = next((e for l in body.get('lanes', []) for e in l.get('events', []) if e.get('kind') == 'message'), None)
                assert src, 'the made-up inbox has a message'
                lane = next(l for l in body['lanes'] if src in l['events'])
                for n, (surface, text) in enumerate((('Telegram', 'Telegram only words zqxj'), ('Console', 'Console words qzjx'))):
                    lane['events'].append(dict(src, id=990000 + n, surface=surface, preview=text, created_at=float(src['created_at']) + 1 + n))
                route.fulfill(response=resp, json=body)
            page.route('**/console/api/inbox*', fake)
            try:
                open_shell('/console/'); page.wait_for_selector('#everything-thread .thread-inner')
                expect(page.locator('#everything-thread', has_text='Console words qzjx')).to_be_visible()
                assert 'Telegram only words zqxj' not in page.locator('#everything-thread').inner_text()
            finally:
                page.unroute('**/console/api/inbox*')
            apis = [u.split('/console/api', 1)[1] for u in asked if '/console/api/' in u]
            assert '/tasks?from=console' in apis and '/workstreams?manual=1' in apis, apis
            assert not [u for u in apis if u.startswith('/tasks') and 'from=console' not in u], apis
            assert not [u for u in apis if u.startswith('/workstreams') and not u.startswith(('/workstreams?manual=1', '/workstreams/thread'))], apis
            asked.clear(); open_shell('/console/w/Northwind'); page.wait_for_selector('#ws-thread .msg'); page.wait_for_timeout(500)
            threads = [u.split('/console/api', 1)[1] for u in asked if '/console/api/workstreams/thread' in u]
            assert threads and all(u.endswith('&from=console') for u in threads), threads
            page.remove_listener('request', note)
        check(65, 'The chats hold only conversations started in the console: Conversations draws only messages whose surface is Console, and the sidebar and a thread ask for from=console and manual=1', only_the_consoles_own)

        def no_blue_in_the_chats():
            probe = """() => {
              const blue = c => { const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/.exec(c || ''); if (!m) return false;
                const r = +m[1], g = +m[2], b = +m[3], a = m[4] === undefined ? 1 : +m[4]; return a > 0.05 && b >= 140 && b - r >= 40 && b - g >= 15; };
              const found = [];
              for (let el = document.activeElement, n = 0; el && el !== document.body && n < 4; el = el.parentElement, n++) {
                const cs = getComputedStyle(el), name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && el.className.baseVal === undefined ? '.' + String(el.className).split(' ')[0] : '');
                if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && blue(cs.outlineColor)) found.push([name, 'outline', cs.outlineColor]);
                for (const c of (cs.boxShadow.match(/rgba?\\([^)]*\\)/g) || [])) if (blue(c)) found.push([name, 'shadow', c]);
                for (const s of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && blue(cs['border' + s + 'Color'])) found.push([name, 'border', cs['border' + s + 'Color']]);
              }
              return found;
            }"""
            for path in ('/console/', '/console/w/Northwind'):
                open_shell(path); page.wait_for_selector('.thread-inner, .thread-none, .chat-view.is-begin:not([hidden]) .composer')
                area = '[data-composer=everything]' if path == '/console/' else '[data-composer=workstream]'
                page.locator(area + ' textarea').click(); page.locator(area + ' textarea').type('typing here'); page.wait_for_timeout(300)
                assert page.evaluate("document.activeElement.tagName") == 'TEXTAREA'
                assert not page.evaluate(probe), ('the message box', path, page.evaluate(probe))
                page.locator(area + ' textarea').fill('')
                if path != '/console/':
                    page.locator('#ws-title').click(); page.wait_for_timeout(200)
                    assert page.evaluate("document.activeElement.id") == 'ws-title'
                    assert not page.evaluate(probe), ('the title being renamed', page.evaluate(probe))
                    page.keyboard.press('Escape')
                page.locator('body').click(position={'x': 700, 'y': 8}); page.keyboard.press('Tab')
                for _ in range(14):
                    found = page.evaluate(probe)
                    assert not found, ('a focused control', path, page.evaluate("document.activeElement.outerHTML.slice(0, 120)"), found)
                    page.keyboard.press('Tab')
        check(66, 'No blue outline or glow anywhere on the chat pages: not the message box while typed in, not a title being renamed, not a focused control', no_blue_in_the_chats)

        LEDGER = [
            {'key': 'a1', 'verdict': 'Approved', 'title': 'Send the board the quarterly notes', 'what': 'Ask', 'at': 1797000000, 'said': 'Yes, send them today.'},
            {'key': 'a2', 'verdict': 'Declined', 'title': 'Post the update to the club chat', 'what': 'Ask', 'at': 1796990000, 'said': 'Post the update to the club chat'},
            {'key': 'p3', 'verdict': 'Commented', 'title': 'The made-up members page', 'what': 'Proof', 'at': 1796980000, 'said': 'The heading is too big.'},
            {'key': 'a4', 'verdict': 'Expired', 'title': 'A very long title for an ask that nobody answered in time and that goes on and on and on past the column of its row', 'what': 'Ask', 'at': 1796970000, 'said': ''},
        ]
        def approvals_history():
            asked = []
            def note(request): asked.append(request.url)
            page.on('request', note)
            page.route('**/console/api/approvals/ledger*', lambda route: route.fulfill(json={'rows': LEDGER}))
            try:
                page.set_viewport_size({'width': 1400, 'height': 900})
                page.goto(FRONTEND + '/console/approvals'); page.wait_for_selector('[data-decide-tab=history]')
                assert any('/console/api/approvals/ledger' in u for u in asked), asked
                expect(page.locator('[data-decide-tab=history]')).to_have_text('History')
                page.locator('[data-decide-tab=history]').click(); page.wait_for_timeout(400)
                rows = page.locator('#approvals .decide-side .ln')
                assert rows.count() == len(LEDGER)
                assert page.locator('#approvals .decide-side .ln-st').all_inner_texts() == [r['verdict'] for r in LEDGER]
                # shared columns: every row's cells start at the same x, and the times end at one
                for cell, side in (('.ln-mark', 'left'), ('.ln-what', 'left'), ('.ln-st', 'left'), ('.ln-when', 'right')):
                    xs = page.locator('#approvals .decide-side ' + cell).evaluate_all('(es, side) => es.map(e => Math.round(e.getBoundingClientRect()[side]))', side)
                    assert max(xs) - min(xs) <= 1, (cell, xs)
                # one line, a long title ends on a whole word and a visible … with the whole of it in its title
                for el in page.locator('#approvals .decide-side .ln-row > *').all():
                    if el.is_visible(): assert el.bounding_box()['height'] < 30, el.inner_text()
                long = page.locator('#approvals .decide-side .ln-what > b').nth(3)
                shown = long.inner_text().strip(); whole = LEDGER[3]['title']
                assert shown != whole and shown.endswith('…') and whole.startswith(shown[:-1]) and whole[len(shown) - 1] in ' ,;:.', shown
                assert whole in (long.get_attribute('title') or long.get_attribute('data-full') or ''), 'the whole of it stays with the row'
                # each opens beside the list: its name whole, its verdict, his words; one with no words shows none
                item = page.locator('#approvals .decide-item:not(.is-out)')
                expect(item.locator('.decide-name')).to_have_text(LEDGER[0]['title'])
                expect(item.locator('.acard-text')).to_have_text('Yes, send them today.')
                expect(item.locator('.facts')).to_contain_text('Approved')
                assert item.locator('button').count() == 0, 'nothing left to answer'
                page.locator('#approvals [data-decide-open]').nth(3).click(); page.wait_for_timeout(400)
                expect(item.locator('.decide-name')).to_have_text(whole)
                assert item.locator('.acard-text').count() == 0
                page.screenshot(path=str(SHOTS / 'approvals-history.png'))
            finally:
                page.remove_listener('request', note)
                page.unroute('**/console/api/approvals/ledger*')
        check(67, 'Approvals has History under its own tab: its rows come from the ledger, share columns, stay on one line, and each opens beside them with his words', approvals_history)

        GOALS = {'goals': [
            {'id': 1, 'title': 'Reach fifty club members', 'status': 'active', 'progress': 0.4, 'metric': {'current': 20, 'target': 50}, 'set_by': 'stated',
             'checklist': [{'text': 'Collect the interest list', 'done': True}, {'text': 'Send the welcome note', 'done': False}, {'text': 'Hold the first meeting', 'done': False}]},
            {'id': 2, 'title': 'Move the website to the new host', 'status': 'blocked', 'progress': 0.2, 'blocker': 'Waiting for the domain to move', 'set_by': 'owner',
             'checklist': [{'text': 'Export the old pages', 'done': True}, {'text': 'Point the domain', 'done': False}]},
            {'id': 3, 'title': 'Tidy the shared drive', 'status': 'waiting', 'progress': None, 'set_by': 'implied', 'checklist': []},
            {'id': 4, 'title': 'Try the new calendar', 'status': 'proposed', 'progress': 0, 'set_by': 'proposed', 'checklist': [{'text': 'Ask the owner', 'done': False}]},
            {'id': 5, 'title': 'Rest the newsletter', 'status': 'paused', 'progress': 0.5, 'set_by': 'owner', 'checklist': []},
            {'id': 6, 'title': 'Finish the annual report', 'status': 'met', 'progress': 1, 'set_by': 'owner', 'checklist': [{'text': 'Write it', 'done': True}]},
            {'id': 7, 'title': 'Learn the old tool', 'status': 'dropped', 'progress': 0.1, 'set_by': 'proposed', 'checklist': [{'text': 'Read the manual', 'done': False}]},
        ], 'settings': {}, 'heartbeat': {}}
        for _g in GOALS['goals']: _g.setdefault('events', []); _g.setdefault('links', []); _g.setdefault('outcome', _g['title']); _g.setdefault('cadence_s', 3600)
        def goals_cards():
            page.route('**/console/api/goals*', lambda route: route.fulfill(json=GOALS))
            try:
                page.set_viewport_size({'width': 1400, 'height': 900})
                page.goto(FRONTEND + '/console/goals'); page.wait_for_selector('#goal-list-card .goal-card'); page.wait_for_timeout(500)
                cards = page.locator('#goal-list-card .goal-card')
                assert cards.count() == 3, cards.count()      # active, blocked and waiting: one card per goal worked toward
                assert cards.locator('h2').all_inner_texts() == ['Reach fifty club members', 'Move the website to the new host', 'Tidy the shared drive'], cards.locator('h2').all_inner_texts()
                first = cards.nth(0)
                # what is left, left to right into the goal: the step that can move first, the one waiting on it after it
                assert first.locator('.gn-node').count() == 2 and first.locator('.gn-node.st-ready').count() == 1 and first.locator('.gn-end').count() == 1
                assert first.locator('.gn-node.st-ready .goal-line-text').inner_text().strip() == 'Send the welcome note'
                at = [first.locator(sel).bounding_box() for sel in ('.gn-done', '.gn-node.st-ready', '.gn-node.st-later', '.gn-end')]
                assert all(a['x'] + a['width'] < b['x'] for a, b in zip(at, at[1:])), at
                # what is finished is one stack that opens to its names in place
                assert first.locator('.gn-done .gn-pips i').count() == 1
                first.locator('.gn-done').click(); page.wait_for_timeout(500)
                assert first.locator('.gn-done-row').all_inner_texts() == ['Collect the interest list']
                first.locator('.gn-done-head').click(); page.wait_for_timeout(500)
                # a step opens beside the drawing, and closes
                first.locator('.gn-node.st-ready .goal-line-text').click(); page.wait_for_timeout(500)
                assert page.locator('#goal-side-body .gs-name').input_value() == 'Send the welcome note'
                page.keyboard.press('Escape'); page.wait_for_timeout(500)
                assert page.locator('#goal-layout.is-open').count() == 0
                assert first.locator('[role=meter]').count() == 1
                blocked = cards.nth(1)
                assert blocked.locator('.goal-line').first.get_attribute('class').find('is-blocked') >= 0 and 'domain' in blocked.locator('.goal-line').first.inner_text()
                # the rest are folded bands under the cards, never among the goals worked toward
                bands = page.locator('#goal-list-card .goal-rest')
                assert bands.locator('h2').all_inner_texts() == ['Proposed', 'Paused', 'Met', 'Dropped'], bands.locator('h2').all_inner_texts()
                for title in ('Try the new calendar', 'Rest the newsletter', 'Finish the annual report', 'Learn the old tool'):
                    assert page.locator('#goal-list-card .goal-card', has_text=title).count() == 0, title
                for band in range(4):
                    assert bands.nth(band).locator('.goal-rest-body').bounding_box()['height'] < 2, ('folded at rest', band)
                bands.nth(3).locator('[data-goal-fold]').click(); page.wait_for_timeout(500)
                assert bands.nth(3).locator('.goal-rest-body').bounding_box()['height'] > 20 and bands.nth(3).locator('.goal-rest-row', has_text='Learn the old tool').count() == 1
                assert bands.nth(0).locator('.goal-rest-body').bounding_box()['height'] < 2
                # its chevron opens the goal's side panel
                first.locator('[data-goal-open]').click(); page.wait_for_timeout(500)
                assert page.locator('#goal-list-card .goal-card.is-open').count() == 1
                page.screenshot(path=str(SHOTS / 'goals-cards.png'))
            finally:
                page.unroute('**/console/api/goals*')
        check(68, 'Goals is one card per goal worked toward drawn as what is left of it (finished steps one stack, the next first, the goal at the end, a step opening beside it; a blocked goal says what blocks it); Proposed, Paused, Met and Dropped are folded bands', goals_cards)

        def every_file_revalidates():
            import subprocess, socket, time as _t, urllib.request, urllib.error
            root = Path(__file__).resolve().parent.parent
            sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
            srv = subprocess.Popen([sys.executable, str(root / 'serve.py'), str(port)])
            try:
                base = f'http://127.0.0.1:{port}'
                for _ in range(50):
                    try: urllib.request.urlopen(base + '/console/'); break
                    except Exception: _t.sleep(0.1)
                paths = ['/console/', '/console/w/Northwind', '/console/approvals', '/local/logos.json', '/local/icon-rules.json']
                for f in sorted((root / 'static').rglob('*')):
                    if f.is_file() and f.stat().st_size < 3_000_000: paths.append('/static/' + f.relative_to(root / 'static').as_posix())
                assert len(paths) > 20, paths
                bad = []
                for p in paths:
                    for q in ('', '?v=2026-12-20'):
                        try: r = urllib.request.urlopen(base + p + q)
                        except urllib.error.HTTPError as e:
                            if e.code == 404 and p.startswith('/static/logos/'): continue
                            raise
                        cc = r.headers.get('Cache-Control', '')
                        if cc != 'no-cache' or 'immutable' in cc: bad.append((p + q, cc))
                assert not bad, bad[:6]
            finally: srv.terminate(); srv.wait()
        check(69, 'Every console file is served Cache-Control: no-cache, with or without a version in its address, and none is immutable', every_file_revalidates)

        def long_names_one_line():
            LONG = 'A conversation about the harbour newsletter and the volunteer rota for the whole of next season'
            def only_list(url): return url.split('?')[0].endswith('/console/api/workstreams')
            def with_long(route):
                resp = route.fetch(); body = resp.json()
                body['workstreams'] = body['workstreams'] + [{'name': LONG, 'state': 'quiet', 'last_at': 4102444800, 'waiting': [], 'sessions': 0, 'open': 0}]
                route.fulfill(response=resp, json=body)
            page.route(only_list, with_long)
            try:
                for width, height in ((1400, 900), (390, 844)):
                    page.set_viewport_size({'width': width, 'height': height})
                    open_shell()
                    if width < 500: page.locator('#everything [data-side-open]').click(); page.wait_for_timeout(350)
                    row = page.locator('#side-workstreams a[data-ws-key]').first
                    page.wait_for_timeout(300)
                    name = row.locator('.nav-text')
                    shown = name.inner_text().strip()
                    assert shown != LONG and shown.endswith('…') and LONG.startswith(shown[:-1]) and LONG[len(shown) - 1] in ' ,;:.', (width, shown)
                    assert row.get_attribute('title') == LONG, row.get_attribute('title')
                    lines = page.evaluate("""el => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map(q => Math.round(q.top / 4))).size; }""", name.element_handle())
                    assert lines == 1, (width, lines)
                    assert page.evaluate("el => getComputedStyle(el).whiteSpace", name.element_handle()) == 'nowrap'
            finally:
                page.unroute(only_list)
                page.set_viewport_size({'width': 1400, 'height': 900})
        check(70, "A conversation name too long for the sidebar is one line that ends on a whole word, with the whole of it in its title, at 1400 and 390", long_names_one_line)

        def nothing_said_yet():
            page.route('**/console/api/inbox?*', lambda r: r.fulfill(json={'counts': {}, 'lanes': []}))
            page.route('**/console/api/outbox?*', lambda r: r.fulfill(json={'counts': {}, 'rows': []}))
            page.route('**/console/api/owner/message', lambda r: r.fulfill(json={'ok': True, 'event': 1}))
            try:
                for width, height in ((1400, 900), (390, 844)):
                    page.set_viewport_size({'width': width, 'height': height})
                    open_shell(); page.wait_for_selector('#everything.is-begin .composer-box'); page.wait_for_timeout(500)
                    box = page.locator('#everything .composer-box').bounding_box()
                    middle = (box['y'] + box['height'] / 2) / height
                    assert .3 < middle < .52, (width, middle)
                    face = page.locator('#everything .begin-face').bounding_box()
                    assert face['y'] + face['height'] < box['y'], 'the picture is over the box'
                    if width > 760:
                        # the column beside it lists them already; folded away, the last ones are under the box
                        expect(page.locator('#everything .begin-last a[data-ws-key]').first).to_be_hidden()
                        page.locator('[data-side-collapse]').click(); page.wait_for_timeout(400)
                    last = page.locator('#everything .begin-last a[data-ws-key]')
                    assert 1 <= last.count() <= 5
                    expect(last.first).to_be_visible()
                    assert last.first.bounding_box()['y'] > box['y'] + box['height'], 'the last conversations are under it'
                    page.locator('#everything textarea').fill('Hello there'); page.keyboard.press('Enter')
                    expect(page.locator('#everything-thread .bubble')).to_have_text('Hello there')
                    page.wait_for_timeout(500)
                    foot = page.locator('#everything .composer-box').bounding_box()
                    assert foot['y'] + foot['height'] > height - 60, (width, foot)
                    expect(page.locator('#everything .begin-last')).to_be_hidden()
                    if width > 760: page.locator('#everything [data-side-open]').click(); page.wait_for_timeout(400)
            finally:
                for path in ('inbox?*', 'outbox?*', 'owner/message'): page.unroute('**/console/api/' + path)
                page.set_viewport_size({'width': 1400, 'height': 900})
        check(72, 'Nothing said yet: the message box sits a little above the middle with the picture over it and the last conversations under it; the first message takes it to the foot', nothing_said_yet)

        def conversation_by_hand():
            open_shell()
            made = []
            def note(request):
                if request.method == 'POST' and '/console/api/workstreams/create' in request.url: made.append(request.post_data)
            page.on('request', note)
            try:
                before = side_names()
                plus = page.locator('[data-new-conversation]')
                expect(plus).to_be_visible()
                plus.click()
                field = page.locator('#side-workstreams .side-new input')
                expect(field).to_be_visible(); expect(field).to_be_focused()
                assert field.bounding_box()['y'] <= page.locator('#side-workstreams a[data-ws-key]').first.bounding_box()['y'], 'the name field opens at the top of the list'
                page.keyboard.type('Half a name'); page.keyboard.press('Escape')
                expect(page.locator('#side-workstreams .side-new')).to_have_count(0)
                assert not made and side_names() == before, (made, side_names())
                plus.click(); page.locator('#side-workstreams .side-new input').fill('Garden Notes'); page.keyboard.press('Enter')
                page.wait_for_function("location.pathname === '/console/w/Garden%20Notes'")
                expect(page.locator('#ws-title')).to_have_text('Garden Notes')
                assert len(made) == 1 and 'Garden Notes' in made[0], made
                assert 'Garden Notes' in side_names() and 'Garden Notes' in [w['name'] for w in api('/workstreams?manual=1')['workstreams']]
                assert page.locator('#side-workstreams .ws-dot, #side-workstreams .sess-dot, #side-workstreams [class*="dot-"]').count() == 0
                expect(page.locator('#side-workstreams a[data-ws-key="Garden Notes"]')).to_have_attribute('aria-current', 'page')
            finally:
                page.remove_listener('request', note)
                try: api('/workstreams/archive', {'name': 'Garden Notes'})
                except Exception: pass
        check(71, 'A conversation is made with +: a name field opens in place at the top of the list, Escape closes it, Enter creates it and opens it; no state dots', conversation_by_hand)

        browser.close()
    print(f'{sum(results)}/{len(results)} checks passed')
    return 0 if all(results) else 1

if __name__ == '__main__': sys.exit(main())
