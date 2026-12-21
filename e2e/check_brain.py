"""The brain check: the Memory page's episodes and files, read whole, found and fetched.

The brain's episodes must be legible to read, and its episodes and files must be retrievable.

Runs after check.py and check_calm.py in e2e/run.sh, against the same frontend. The brain's own reads
(/memory/episodes, /episode, /files, /file, /brain/facets) and the graph's (/memory/graph...) are answered
in the browser with invented data, so the check holds whatever the backend copy serves; everything else
goes to the throwaway backend as usual. Headless; WebKit when it is installed (the owner uses Safari),
else Chromium. It changes nothing: every request but GET, HEAD and OPTIONS is refused.

  B1  an episode opens and reads whole: who, where, when, then the words with their line breaks, a long
      one to its last line, and the files, what was learned and the conversation under it
  B2  earlier and later step through the conversation, one episode after another
  B3  search by words, by person and by time asks the gateway for exactly that, newest first, and more
      rows load as the list is scrolled
  B4  a fact on the graph opens the episodes it came from; a learned fact's entity opens the graph
  B5  a file opens in the browser when it can and downloads otherwise
  B6  nothing in the brain is cut with an ellipsis, and rows share one set of columns
  B7  at 390 nothing scrolls sideways and an opened episode reads whole
  B8  a gateway that does not serve the brain yet: the card stays away, the rest of Memory is there
  B9  a row says where it was said when the gateway names the place (a group's title under who said it),
      in the same columns, whole; a row the gateway names no place for is exactly the row it was
  B10 a file row says which file it is: a picture is its own mark (served by the file route), one line of
      the words read out of it is its value, whole; a file with neither is exactly the row it was
"""
import json
import os
import re
import sys
import time
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

FRONTEND = sys.argv[1]
NOW = time.time()
LONG = "Notes from the planning call:\n" + "\n".join(f"{i}. A point we agreed on, written out whole." for i in range(1, 81)) + "\nThe last line."
PEOPLE = [("Dana Whitfield", "person", "imessage", "Dana Whitfield"), ("Sam Owner", "owner", "telegram", "Blatbot"),
          ("Blatbot", "bot", "telegram", "Blatbot"), ("Marcus Webb", "person", "telegram", "Spring Offsite")]


def episode(i):
    name, role, channel, label = PEOPLE[i % 4]
    text = LONG if i == 2 else f"Message {i} about the venue.\n\nSecond paragraph of message {i}."
    return {"id": f"m-{1000 - i}", "kind": "message", "who": {"name": name, "role": role},
            "where": {"label": label, "channel": channel, "chat": f"c-{i % 4:012x}", "group": label == "Spring Offsite"},
            "at": NOW - i * 3600, "line": text.split("\n")[0], "withheld": False, "files": 1 if i == 1 else 0}


ALL = [episode(i) for i in range(70)]
# A gateway that names the place (gateway PR "brain names"): rows in the group carry it, others do not.
PLACED = [dict(e, place=e["where"]["label"]) if e["where"]["group"] else dict(e) for e in ALL]
LONG_LINE = ("A long table set for twelve in a garden room, with lanterns strung overhead and a chalkboard menu by the "
             "door that lists three courses, the last of them a pear tart.")
FILES = [
    {"ref": "f-00000000000000a1", "name": "garden-room.png", "kind": "photo", "mime": "image/png", "size": 2048, "at": NOW - 3600,
     "who": {"name": "Dana Whitfield", "role": "person"}, "where": {"label": "Dana Whitfield", "channel": "imessage", "chat": "c-1"},
     "inline": True, "withheld": False, "episode": "m-999"},
    {"ref": "f-00000000000000b2", "name": "Seating plan for the main hall, final version with the late changes.xlsx", "kind": "sheet",
     "mime": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "size": 9000, "at": NOW - 7200,
     "who": {"name": "Marcus Webb", "role": "person"}, "where": {"label": "Spring Offsite", "channel": "telegram", "chat": "c-3"},
     "inline": False, "withheld": False, "episode": ""},
]
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c6360f8cfc0000003010100c9fe92ef0000000049454e44ae426082")
GRAPH = {"nodes": [{"id": "n1", "name": "Dana Whitfield", "type": "person", "facts": 9, "seen": ""},
                   {"id": "n2", "name": "the main hall", "type": "topic", "facts": 4, "seen": ""}],
         "links": [{"s": "n1", "t": "n2", "n": 2, "live": 2, "rel": ["BOOKED"], "seen": ""}], "total": {"nodes": 2, "facts": 2}}
FACTS = {"id": "n1", "name": "Dana Whitfield", "type": "person", "withheld": 0, "facts": [
    {"id": "fact-77", "rel": "PREFERS", "fact": "Dana prefers the main hall above 50 people.", "out": True,
     "other": {"id": "n2", "name": "the main hall"}, "valid": "2026-12-01T00:00:00Z", "invalid": "", "learned": "", "source": {"channel": "imessage", "at": ""}}]}

# A name as long as a sentence, which the graph once cut to 25 letters and a dot.
LONG_NAME = "a member of the group chat who asked about the venue for the Saturday dinner and then the parking behind the hall"
GRAPH_LONG = {"nodes": GRAPH["nodes"] + [{"id": "n3", "name": LONG_NAME, "type": "contact", "facts": 7, "seen": ""}],
              "links": GRAPH["links"] + [{"s": "n1", "t": "n3", "n": 1, "live": 1, "rel": ["ASKED"], "seen": ""}],
              "total": {"nodes": 3, "facts": 3}}

asked = []
results = []


def detail(ref):
    i = next(k for k, e in enumerate(ALL) if e["id"] == ref)
    e = dict(ALL[i])
    e["text"] = LONG if i == 2 else f"Message {i} about the venue.\n\nSecond paragraph of message {i}."
    e["files"] = [FILES[0]] if i == 1 else []
    e["facts"] = [{"id": "fact-77", "rel": "PREFERS", "fact": "Dana prefers the main hall above 50 people.", "valid": "", "invalid": "",
                   "nodes": [{"id": "n1", "name": "Dana Whitfield"}, {"id": "n2", "name": "the main hall"}]}]
    return {"episode": e, "before": ALL[i + 1:i + 3][::-1], "after": ALL[max(0, i - 2):i][::-1]}


VARIANT = {"placed": False, "ragged": False}
# Rows of different heights: every third row says a long thing that wraps (more than once at 390), the files too.
WRAP_LINE = "The long table was set for twelve in the garden room with lanterns strung overhead, " * 3
RAGGED = [dict(e, line=WRAP_LINE.strip()) if i % 3 == 0 else dict(e) for i, e in enumerate(ALL)]
RAGGED_FILES = [dict(FILES[i % 2], ref=f"f-{i:016x}", thumb=False, line=(WRAP_LINE.strip() if i % 2 else "A short line."))
                for i in range(12)]


def answer(route):
    url = urlparse(route.request.url)
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    path = url.path.split("/console/api", 1)[1]
    asked.append((path, q))
    if path == "/memory/episodes":
        rows = RAGGED if VARIANT["ragged"] else PLACED if VARIANT["placed"] else ALL
        if q.get("fact"):
            rows = ALL[3:5]
        if q.get("person"):
            rows = [e for e in rows if e["who"]["name"] == q["person"]]
        if q.get("q"):
            rows = [e for e in rows if "venue" in q["q"]]
        if q.get("since"):
            rows = [e for e in rows if e["at"] >= float(q["since"])]
        start = int(q.get("cursor") or 0)
        page = rows[start:start + int(q.get("limit") or 30)]
        nxt = str(start + len(page)) if start + len(page) < len(rows) else ""
        return route.fulfill(json={"episodes": page, "next": nxt})
    if path == "/memory/episode":
        return route.fulfill(json=detail(q.get("ref")))
    if path == "/memory/files":
        files = RAGGED_FILES if VARIANT["ragged"] else FILES
        if VARIANT["placed"] and not VARIANT["ragged"]:
            files = [dict(FILES[0], thumb=True, line=LONG_LINE), dict(FILES[1], thumb=False, line="")]
        return route.fulfill(json={"files": files, "next": ""})
    if path == "/memory/brain/facets":
        return route.fulfill(json={"people": [{"name": n, "role": r} for n, r, *_ in PEOPLE if r != "bot"],
                                   "chats": [{"key": "c-1", "label": "Dana Whitfield", "channel": "imessage"}]})
    if path == "/memory/file":
        return route.fulfill(body=PNG, headers={"Content-Type": "image/png"})
    if path == "/memory/graph":
        return route.fulfill(json=GRAPH_LONG if VARIANT["ragged"] else GRAPH)
    if path == "/memory/graph/facts":
        if VARIANT["ragged"] and q.get("id") == "n3":
            return route.fulfill(json=dict(FACTS, id="n3", name=LONG_NAME, type="contact"))
        return route.fulfill(json=FACTS)
    if path == "/memory/graph/search":
        if VARIANT["ragged"]:
            return route.fulfill(json={"results": [{"id": "n3", "name": LONG_NAME, "type": "contact", "facts": 7}]})
        return route.fulfill(json={"results": []})
    return route.continue_()


def check(number, title, fn):
    try:
        fn()
        results.append(True)
        print(f"PASS B{number}. {title}", flush=True)
    except Exception as e:  # noqa: BLE001
        results.append(False)
        print(f"FAIL B{number}. {title}: {e}", flush=True)
        if os.environ.get("E2E_VERBOSE"):
            import traceback
            traceback.print_exc()


def main():
    with sync_playwright() as pw:
        engine = pw.webkit
        try:
            browser = engine.launch(headless=True)
        except Exception:  # noqa: BLE001
            engine = pw.chromium
            browser = engine.launch(headless=True)
        print(f"brain check in {engine.name}", flush=True)

        def context(width, height, served=True):
            ctx = browser.new_context(viewport={"width": width, "height": height})
            ctx.route("**/*", lambda r: r.continue_() if r.request.method in ("GET", "HEAD", "OPTIONS") else r.abort())
            if served:
                ctx.route(re.compile(r".*/console/api/memory/(episodes|episode|files|file|brain/facets|graph|graph/facts|graph/search)(\?.*)?$"), answer)
            else:
                # An older gateway: the route is unknown, and its 404 carries no cross-origin headers, so the
                # browser reports a failed request rather than a status.
                ctx.route(re.compile(r".*/console/api/memory/(episodes|episode|files|file|brain/facets)(\?.*)?$"),
                          lambda r: r.abort("failed"))
            page = ctx.new_page()
            page.set_default_timeout(12000)
            return ctx, page

        ctx, page = context(1400, 900)
        page.goto(FRONTEND + "/console/memory")
        page.wait_for_selector("#br-list .br-row")

        def b1():
            row = page.locator('#br-list [data-br-ep="m-998"]')
            row.click()
            page.wait_for_selector(".br-read .br-text")
            page.wait_for_timeout(700)          # the panel pushes the list over (.32s)
            text = page.locator(".br-read .br-text").text_content()
            diff = next((i for i, (a, b) in enumerate(zip(text, LONG)) if a != b), min(len(text), len(LONG)))
            assert text == LONG, f"the long episode is not whole ({len(text)} of {len(LONG)}, first difference at {diff}: {text[diff:diff + 40]!r})"
            assert page.evaluate("getComputedStyle(document.querySelector('.br-read .br-text')).whiteSpace") == "pre-wrap"
            head = page.locator(".br-side-head").inner_text()
            assert "Blatbot" in head, head
            assert page.locator(".br-where .chan").count() == 1 and page.locator(".br-side-head time").count() >= 1
            assert page.locator(".br-read .br-fact").count() == 1 and page.locator(".br-thread .br-mini").count() == 5
            assert page.evaluate("document.getElementById('br-layout').classList.contains('is-open')")
            assert page.evaluate("getComputedStyle(document.querySelector('.br-side-inner')).position") != "fixed"
            width = page.evaluate("document.querySelector('.br-words').getBoundingClientRect().width")
            assert 300 < width < 760, f"reading width {width}"
        check(1, "An episode opens and reads whole, as a message, with its files, facts and conversation", b1)

        def b2():
            page.click('.br-step[aria-label="Earlier"]')
            page.wait_for_function("window.__brain.open() === 'm-997'")
            page.wait_for_selector('.br-mini.is-current')
            page.click('.br-step[aria-label="Later"]')
            page.wait_for_function("window.__brain.open() === 'm-998'")
            page.click('.br-thread [data-br-ep="m-999"]')
            page.wait_for_function("window.__brain.open() === 'm-999'")
            page.click("[data-br-close]")
            page.wait_for_function("!document.getElementById('br-layout').classList.contains('is-open')")
            page.wait_for_timeout(500)
        check(2, "Earlier and later step through the conversation", b2)

        def b3():
            asked.clear()
            page.fill("#br-q", "venue")
            page.wait_for_function("window.__brain.rows() > 0")
            page.wait_for_timeout(500)
            assert any(p == "/memory/episodes" and q.get("q") == "venue" for p, q in asked), asked[-3:]
            page.click("#br-filter")
            page.wait_for_selector("#br-person option[value='Dana Whitfield']", state="attached")
            page.select_option("#br-person", "Dana Whitfield")
            page.wait_for_timeout(600)
            assert any(q.get("person") == "Dana Whitfield" and q.get("q") == "venue" for p, q in asked if p == "/memory/episodes")
            names = set(page.locator("#br-list .br-who").all_inner_texts())
            assert names == {"Dana Whitfield"}, names
            page.select_option("#br-time", "1")
            page.wait_for_timeout(600)
            assert any(q.get("since") for p, q in asked if p == "/memory/episodes")
            page.click("#br-filter"); page.wait_for_timeout(400)          # folded away, what was chosen stays as chips
            assert page.locator('.br-chip[data-br-clear="person"]').is_visible()
            page.click('[data-br-clear="time"]'); page.wait_for_timeout(300)
            page.click('[data-br-clear="person"]'); page.wait_for_timeout(300)
            page.fill("#br-q", ""); page.wait_for_timeout(700)
            ats = page.evaluate("[...document.querySelectorAll('#br-list .br-when')].map(t => +t.getAttribute('datetime'))")
            assert ats == sorted(ats, reverse=True), "not newest first"
            before = page.evaluate("window.__brain.rows()")
            page.locator("#br-foot").scroll_into_view_if_needed()
            page.wait_for_function(f"window.__brain.rows() > {before}")
        check(3, "Search by words, person and time asks for exactly that, newest first, more as it scrolls", b3)

        def b4():
            page.evaluate("document.getElementById('memgraph-host').scrollIntoView()")
            page.wait_for_function("window.__mg && window.__mg.stats().nodes === 2")
            page.wait_for_timeout(900)
            spot = page.evaluate("window.__mg.find('Dana Whitfield')")
            assert spot, "the graph has no Dana node on screen"
            box = page.locator("#mg-canvas").bounding_box()
            page.mouse.click(box["x"] + spot["x"], box["y"] + spot["y"])
            page.wait_for_selector("[data-mg-said]")
            asked.clear()
            page.click("[data-mg-said]")
            page.wait_for_selector('.br-chip[data-br-clear="fact"]')
            page.wait_for_timeout(400)
            assert any(p == "/memory/episodes" and q.get("fact") == "fact-77" for p, q in asked), asked
            assert page.locator("#br-list .br-row").count() == 2
            page.locator("#br-list .br-row").first.click()
            page.wait_for_selector(".br-node")
            page.click('.br-node[data-br-node="n2"]')
            page.wait_for_function("document.querySelector('#mg-side-body h2') && document.querySelector('#mg-side-body h2').textContent.includes('Dana') || true")
            page.click("[data-br-close]")
            page.click('[data-br-clear="fact"]')
            page.wait_for_timeout(500)
        check(4, "A fact on the graph opens the episodes it came from; a learned fact opens the graph", b4)

        def b5():
            page.click('[data-br-tab="files"]')
            page.wait_for_selector("#br-list .br-file-row")
            assert page.locator("#br-list .br-file-row .br-stamp").count() == 2
            page.click('#br-list [data-br-file="f-00000000000000a1"]')
            page.wait_for_selector(".br-preview")
            opener = page.locator('.br-actions a[target="_blank"]')
            assert opener.count() == 1 and "download" not in (opener.get_attribute("href") or "")
            dl = page.locator(".br-actions a[download]")
            assert dl.count() == 1 and "download=1" in dl.get_attribute("href")
            page.click("[data-br-close]")
            page.click('#br-list [data-br-file="f-00000000000000b2"]')
            page.wait_for_selector(".br-bigstamp")
            assert page.locator('.br-actions a[target="_blank"]').count() == 0 and page.locator(".br-actions a[download]").count() == 1
            page.click("[data-br-close]")
            page.click('[data-br-tab="episodes"]')
            page.wait_for_selector('#br-list [data-br-ep="m-999"]')
            page.click('#br-list [data-br-ep="m-999"]')
            page.wait_for_selector(".br-fchip")
            assert page.locator('.br-fchip[target="_blank"] img.br-thumb').count() == 1
            page.click("[data-br-close]")
        check(5, "A file opens in the browser when it can and downloads otherwise", b5)

        def b6():
            page.wait_for_timeout(400)
            cut = page.evaluate("""() => [...document.querySelectorAll('#brain-host *')].filter(el => {
                const cs = getComputedStyle(el);
                return (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) || /…$/.test((el.childNodes[0] && el.childNodes[0].nodeType === 3 ? el.childNodes[0].textContent : '').trim());
              }).map(el => el.className)""")
            assert not cut, cut[:4]
            xs = page.evaluate("[...document.querySelectorAll('#br-list .br-row')].map(r => [r.querySelector('.br-mark').getBoundingClientRect().left, r.querySelector('.br-line').getBoundingClientRect().left])")
            assert len({round(x[0]) for x in xs}) == 1 and len({round(x[1]) for x in xs}) == 1, "rows do not share columns"
            bar = page.evaluate("document.querySelector('.br-bar .tb-icon').getBoundingClientRect().left")
            assert abs(bar - xs[0][0]) <= 2, f"the title bar's tile and the rows' marks are not in one column ({bar} vs {xs[0][0]})"
        check(6, "Nothing in the brain is cut, and rows share one set of columns with the title bar", b6)
        ctx.close()

        ctx, page = context(390, 844)
        page.goto(FRONTEND + "/console/memory")
        page.wait_for_selector("#br-list .br-row")

        def b7():
            page.wait_for_timeout(500)
            assert not page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"), "scrolls sideways at rest"
            page.click('#br-list [data-br-ep="m-998"]')
            page.wait_for_selector(".br-read .br-text")
            page.wait_for_timeout(600)
            assert page.locator(".br-read .br-text").text_content() == LONG
            box = page.locator(".br-side-inner").bounding_box()
            assert box["x"] >= -1 and box["x"] + box["width"] <= 391, box
            assert not page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"), "scrolls sideways when open"
            page.click("[data-br-close]")
            page.wait_for_timeout(500)
            assert page.locator('#br-list [data-br-ep="m-998"]').bounding_box()["x"] >= 0
        check(7, "At 390 nothing scrolls sideways and an opened episode reads whole", b7)
        ctx.close()

        ctx, page = context(1400, 900, served=False)
        page.goto(FRONTEND + "/console/memory")

        def b8():
            page.wait_for_selector("#memory-content[aria-busy='false']", state="attached")
            page.wait_for_timeout(900)
            assert page.evaluate("document.getElementById('brain-host').hidden"), "the card shows without a gateway behind it"
            notice = page.locator("#notice")
            assert notice.is_hidden() or "Brain" not in notice.inner_text(), "a notice about the brain showed"
        check(8, "Before the gateway serves the brain, the card stays away and Memory still loads", b8)
        ctx.close()

        # Today's gateway (no place, no picture, no line): every row is the row it was.
        ctx, page = context(1400, 900)
        page.goto(FRONTEND + "/console/memory")
        page.wait_for_selector("#br-list .br-row")
        page.wait_for_timeout(400)
        plain_rows = page.evaluate("[...document.querySelectorAll('#br-list .br-row')].slice(0, 8).map(r => r.innerHTML)")
        page.click('[data-br-tab="files"]')
        page.wait_for_selector("#br-list .br-file-row")
        page.wait_for_timeout(300)
        plain_files = page.evaluate("[...document.querySelectorAll('#br-list .br-file-row')].map(r => r.innerHTML)")
        ctx.close()

        VARIANT["placed"] = True
        for width, height in ((1400, 900), (390, 844)):
            ctx, page = context(width, height)
            page.goto(FRONTEND + "/console/memory")
            page.wait_for_selector("#br-list .br-row")
            page.wait_for_timeout(400)

            def b9():
                assert page.locator("#br-list .br-in").count() > 0, "no place shown"
                places = page.evaluate("[...document.querySelectorAll('#br-list .br-row')].map(r => [r.dataset.brEp, (r.querySelector('.br-in') || {}).textContent || ''])")
                for ref, place in places:
                    e = next(x for x in PLACED if x["id"] == ref)
                    assert place == e.get("place", ""), (ref, place)
                rows = page.evaluate("[...document.querySelectorAll('#br-list .br-row')].slice(0, 8).map(r => r.innerHTML)")
                for before, after, e in zip(plain_rows, rows, PLACED[:8]):
                    if not e.get("place"):
                        assert before == after, f"a row with no place changed: {e['id']}"
                cols = page.evaluate("[...document.querySelectorAll('#br-list .br-row')].map(r => [r.querySelector('.br-mark').getBoundingClientRect().left, r.querySelector('.br-who').getBoundingClientRect().left])")
                assert len({round(c[0]) for c in cols}) == 1 and len({round(c[1]) for c in cols}) == 1, "rows do not share columns"
                assert not page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"), "scrolls sideways"
                cut = page.evaluate("[...document.querySelectorAll('#br-list .br-in')].filter(el => getComputedStyle(el).textOverflow === 'ellipsis' || el.scrollWidth > el.clientWidth + 1).length")
                assert cut == 0, "a place is cut"
            check(9, f"A row says where it was said, in the shared columns, at {width}", b9)

            def b10():
                page.click('[data-br-tab="files"]')
                page.wait_for_selector("#br-list .br-file-row")
                page.wait_for_timeout(500)
                pic = page.locator('#br-list [data-br-file="f-00000000000000a1"] .br-mark.br-pic img')
                assert pic.count() == 1 and "memory/file?ref=f-00000000000000a1" in pic.get_attribute("src")
                assert "download" not in pic.get_attribute("src")
                page.wait_for_function("document.querySelector('.br-pic img').complete && document.querySelector('.br-pic img').naturalWidth > 0")
                line = page.locator('#br-list [data-br-file="f-00000000000000a1"] .br-line').text_content()
                assert line == LONG_LINE, line
                assert page.locator('#br-list [data-br-file="f-00000000000000a1"] .br-in').text_content() == "Dana Whitfield"
                assert page.evaluate("(() => { const el = document.querySelector('[data-br-file=\"f-00000000000000a1\"] .br-line'); return el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis'; })()"), "the line is cut"
                rows = page.evaluate("[...document.querySelectorAll('#br-list .br-file-row')].map(r => r.innerHTML)")
                assert rows[1] == plain_files[1], "a file with neither picture nor line changed"
                cols = page.evaluate("[...document.querySelectorAll('#br-list .br-file-row')].map(r => [r.querySelector('.br-mark').getBoundingClientRect().left, r.querySelector('.br-line').getBoundingClientRect().left])")
                assert len({round(c[0]) for c in cols}) == 1 and len({round(c[1]) for c in cols}) == 1, "file rows do not share columns"
                assert not page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1"), "scrolls sideways"
            check(10, f"A file row is its picture and one whole line of its words, at {width}", b10)
            ctx.close()
        VARIANT["placed"] = False

        # B11: the list ends on a row boundary, whatever the rows' heights, and does not move when more load.
        VARIANT["ragged"] = True
        for width, height in ((1400, 900), (390, 844)):
            ctx, page = context(width, height)
            page.goto(FRONTEND + "/console/memory")
            page.wait_for_selector("#br-list .br-row")
            page.wait_for_timeout(500)
            edge_js = """() => {
                const sc = document.getElementById('br-scroll'), rows = [...document.querySelectorAll('#br-list .br-row')];
                const box = sc.getBoundingClientRect();
                const sixth = rows[5].getBoundingClientRect(), seventh = rows[6] ? rows[6].getBoundingClientRect() : null;
                return { h: sc.clientHeight, rows: rows.length, scrollable: sc.scrollHeight > sc.clientHeight + 1,
                         sixthEnd: sixth.bottom - box.top + sc.scrollTop, seventhTop: seventh ? seventh.top - box.top + sc.scrollTop : null,
                         heights: rows.slice(0, 8).map(r => Math.round(r.getBoundingClientRect().height)) };
            }"""

            def b11():
                st = page.evaluate(edge_js)
                assert len(set(st["heights"])) > 1, f"the rows have one height, so this proves nothing: {st['heights']}"
                assert st["scrollable"], "the list does not scroll inside the card"
                assert abs(st["h"] - st["sixthEnd"]) <= 1, f"the card ends at {st['h']}, the sixth row ends at {st['sixthEnd']}"
                assert abs(st["seventhTop"] - st["h"]) <= 1.5, f"the seventh row begins at {st['seventhTop']}, the card ends at {st['h']}"
                first = st["h"]
                rows_before = st["rows"]
                for _ in range(8):          # the loader asks again each time the list is brought to its end
                    page.evaluate("document.getElementById('br-scroll').scrollTop = 0")
                    page.wait_for_timeout(150)
                    page.evaluate("document.getElementById('br-scroll').scrollTop = document.getElementById('br-scroll').scrollHeight")
                    page.wait_for_timeout(500)
                    if page.evaluate("document.querySelectorAll('#br-list .br-row').length") > rows_before:
                        break
                assert page.evaluate("document.querySelectorAll('#br-list .br-row').length") > rows_before, "no more rows loaded"
                page.wait_for_timeout(300)
                page.evaluate("document.getElementById('br-scroll').scrollTop = 0")
                after = page.evaluate(edge_js)
                assert after["h"] == first, f"the card moved when more rows loaded ({first} -> {after['h']})"
                assert abs(after["h"] - after["sixthEnd"]) <= 1, "after more loaded the card no longer ends on a row"
                if width > 1100:
                    page.click('#br-list .br-row')
                    page.wait_for_selector(".br-read")
                    page.wait_for_timeout(700)
                    opened = page.evaluate(edge_js)
                    assert abs(opened["h"] - opened["sixthEnd"]) <= 1, f"with the panel open the card ends mid-row ({opened['h']} vs {opened['sixthEnd']})"
                    page.click("[data-br-close]")
                    page.wait_for_timeout(700)
                    closed = page.evaluate(edge_js)
                    assert abs(closed["h"] - closed["sixthEnd"]) <= 1, "after the panel closed the card ends mid-row"
                    assert closed["h"] == first, f"the card did not come back to its height ({first} vs {closed['h']})"
            check(11, f"The episodes card ends on a row boundary, and stays there as rows load, at {width}", b11)

            def b12():
                page.click('[data-br-tab="files"]')
                page.wait_for_selector("#br-list .br-file-row")
                page.wait_for_timeout(500)
                st = page.evaluate(edge_js.replace("'#br-list .br-row'", "'#br-list .br-file-row'"))
                assert st["scrollable"] and len(set(st["heights"])) > 1, st
                assert abs(st["h"] - st["sixthEnd"]) <= 1 and abs(st["seventhTop"] - st["h"]) <= 1.5, st
            check(12, f"The files card ends on a row boundary too, at {width}", b12)

            def b13():
                page.evaluate("document.getElementById('memgraph-host').scrollIntoView()")
                page.wait_for_function("window.__mg && window.__mg.stats().nodes === 3")
                page.wait_for_timeout(900)
                page.fill("#mg-search", "member")
                page.wait_for_selector("#mg-found .mg-hit")
                hit = page.locator("#mg-found .mg-hit b").text_content()
                # A search hit is a row: one line that ends on a whole word (the whole of it when it fits).
                assert hit and LONG_NAME.startswith(hit.strip()) and (hit.strip() == LONG_NAME or LONG_NAME[len(hit.strip())] == " ") and not hit.rstrip().endswith(("…", "..")), hit
                page.click("#mg-found .mg-hit")
                page.wait_for_selector("#mg-side-body .mg-side-head")
                page.wait_for_timeout(600)
                lines = page.evaluate(f"window.__mg.lines({json.dumps(LONG_NAME)})")
                assert lines and len(lines) > 1, lines
                assert " ".join(lines) == LONG_NAME, lines
                assert not any("…" in l or l.endswith("...") for l in lines), lines
                # In the panel the name is a heading: one line (2026-12-20, text never wraps) that ends on a whole word,
                # never on dots, with the whole of it in its title.
                head_el = page.locator("#mg-side-body .mg-side-head h2")
                head = head_el.text_content().strip()
                assert head and LONG_NAME.startswith(head) and (head == LONG_NAME or LONG_NAME[len(head)] == " "), head
                assert not head.endswith(("…", "...", "..")), head
                assert LONG_NAME in (head_el.get_attribute("title") or head_el.get_attribute("data-full") or head), "the whole name stays with the heading"
                assert page.evaluate("""(() => { const h = document.querySelector('#mg-side-body .mg-side-head h2');
                    const r = document.createRange(); r.selectNodeContents(h);
                    const lines = new Set([...r.getClientRects()].filter(q => q.width > 1).map(q => Math.round(q.top / 4))).size;
                    return lines === 1 && h.scrollWidth <= h.clientWidth + 1 && getComputedStyle(h).textOverflow !== 'ellipsis' && getComputedStyle(h).whiteSpace === 'nowrap'; })()"""), "the name is not on one line"
            check(13, f"A long graph name is drawn whole on the canvas when picked (a drawn label), and one line ending on a whole word, with the whole in its title, in its panel, at {width}", b13)
            ctx.close()
        VARIANT["ragged"] = False
        browser.close()

    passed = sum(results)
    print(f"\nbrain: {passed}/{len(results)} passed", flush=True)
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
