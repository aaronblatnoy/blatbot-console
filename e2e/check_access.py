"""The access check: who can read the brain, on the Memory page.

The owner (2026-12-14): "i'd like to have a lot of visibility / control over permissions for the brain."

Needs only the frontend. Every /console/api read is answered in the browser with invented data (the
gateway's own tests hold the rules; this holds what the page draws from them); anything else is a 404.
Headless; WebKit when it is installed, else Chromium. It changes nothing: every request but GET, HEAD and
OPTIONS is refused.

  A1  a fact in the graph's side panel shows its access mark and who reads it as counts, no words at rest
  A2  a click on the counts opens the names, grouped by people, roles, teams and group chats, and closes again
  A3  View as lists the owner, people, roles, teams and group chats; a search asks the gateway for exactly
      that reader and query and shows the facts it returns, each with its mark
  A4  a fact only the owner reads shows the lock mark and no counts
  A5  an opened episode shows who reads it
  A6  at 390 nothing scrolls sideways
  A7  the opened fold holds the controls; Owner only then Save asks the gateway for exactly that, and the
      panel is read again
  A8  Named people and chats send their ids
  A9  Forget takes a second click, and only then asks the gateway (with its confirm)
  A10 an overridden fact's Undo sends its change; the mark carries the override
  A15 overrides only narrow: Named offers only the people and chats the rules already let read the fact, and
      Team is off for a fact no team reads
  A11 the change list opens under View as's title bar with an Undo per change that can still be undone
  A13 a fact that recalls returned shows how many times as a value at rest; opened, who it was shown to and when
  A14 an opened fact shows its history (each version, the current one marked, with its dates); the entity's
      summary opens from the panel's head
  A12 a role's memory grants open from the title bar; a change is reviewed before it is confirmed, and the
      confirm carries the review's token
  A16 picking a reader turns the whole page into that reader's view with no search typed: the episodes, the
      files, the graph and View as's own list are asked for with that reader (as_kind, as_id; View as with kind and
      id) and drawn from the answers; a reader who reads nothing gets the dash in each; the picker carries the mark
      and no words are added anywhere; the owner (the first choice) asks without a reader again and View as's list
      is gone

  python e2e/check_access.py http://127.0.0.1:18795 [shot-dir]
"""
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

FRONTEND = sys.argv[1]
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
READERS = {"people": [{"id": "p_dana", "name": "Dana Whitfield"}, {"id": "p_marcus", "name": "Marcus Webb"},
                      {"id": "p_nadia", "name": "Nadia Osei"}],
           "roles": [{"id": "friend", "name": "friend"}, {"id": "cobalt", "name": "cobalt"}],
           "teams": [{"id": "cobalt", "name": "cobalt"}],
           "chats": [{"id": "c-00000000000a", "name": "Spring Offsite"}]}
CHAT_READERS = {"people": ["p_dana", "p_marcus"], "roles": ["friend"], "teams": [], "chats": ["c-00000000000a"]}
NOBODY = {"people": [], "roles": [], "teams": [], "chats": []}
FACT = {"id": "fact-77", "rel": "PREFERS", "fact": "Dana prefers the main hall above 50 people.", "out": True,
        "other": {"id": "n2", "name": "the main hall"}, "valid": "2026-12-01T00:00:00Z", "invalid": "", "learned": "",
        "source": {"channel": "imessage", "at": ""},
        "access": {"mark": "chat", "teams": [], "chats": [{"id": "c-00000000000a", "name": "Spring Offsite"}]}, "readers": CHAT_READERS, "rule": CHAT_READERS, "shown": 3}
OWNER_FACT = dict(FACT, id="fact-78", shown=0, fact="The deposit was paid from the personal account.",
                  access={"mark": "owner", "teams": [], "chats": []}, readers=NOBODY, rule=NOBODY,
                  override={"mode": "owner", "team": "", "people": [], "chats": [], "audit": 41})
GRAPH = {"nodes": [{"id": "n1", "name": "Dana Whitfield", "type": "person", "facts": 9, "seen": ""},
                   {"id": "n2", "name": "the main hall", "type": "topic", "facts": 4, "seen": ""}],
         "links": [{"s": "n1", "t": "n2", "n": 2, "live": 2, "rel": ["BOOKED"], "seen": ""}], "total": {"nodes": 2, "facts": 2}}
EPISODE = {"id": "m-999", "kind": "message", "who": {"name": "Dana Whitfield", "role": "person"},
           "where": {"label": "Spring Offsite", "channel": "telegram", "chat": "c-00000000000a", "group": True},
           "at": 1797000000, "line": "Can we book the main hall?", "withheld": False, "files": 0}
FILE = {"ref": "f-00000000000000aa", "name": "floor plan.pdf", "kind": "pdf", "mime": "application/pdf", "size": 1200,
        "at": 1797000000, "who": {"name": "Dana Whitfield", "role": "person"}, "line": "",
        "where": {"label": "Spring Offsite", "channel": "telegram", "chat": "c-00000000000a"},
        "inline": True, "withheld": False, "thumb": False, "episode": "m-999"}
asked = []
posted = []


def last_asked(path):
    return next((q for p, q in reversed(asked) if p == path), None)


def as_of(q):
    return (q or {}).get("as_kind"), (q or {}).get("as_id")


def answer(route):
    url = urlparse(route.request.url)
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    if "/console/api" not in url.path:
        return route.abort()
    path = url.path.split("/console/api", 1)[1]
    asked.append((path, q))
    if path == "/memory/readers":
        return route.fulfill(json=READERS)
    empty = q.get("as_kind") == "role" and q.get("as_id") == "cobalt"     # a reader who reads nothing
    if path == "/memory/viewas":
        facts = [FACT] if q.get("kind") == "person" else [FACT, OWNER_FACT] if q.get("kind") == "owner" else []
        return route.fulfill(json={"facts": facts, "reads": "some"})
    if path == "/memory/graph":
        return route.fulfill(json={"nodes": [], "links": [], "total": {"nodes": 0, "facts": 0}} if empty else GRAPH)
    if path == "/memory/files":
        return route.fulfill(json={"files": [] if empty else [FILE], "next": ""})
    if path == "/memory/graph/facts":
        return route.fulfill(json={"id": "n1", "name": "Dana Whitfield", "type": "person", "withheld": 0, "facts": [FACT, OWNER_FACT]})
    if path == "/memory/graph/search":
        return route.fulfill(json={"results": [{"id": "n1", "name": "Dana Whitfield", "type": "person", "facts": 9}]})
    if path == "/memory/episodes":
        return route.fulfill(json={"episodes": [] if empty else [EPISODE], "next": ""})
    if path == "/memory/episode":
        return route.fulfill(json={"episode": dict(EPISODE, text="Can we book the main hall?", files=[], facts=[],
                                                   access=FACT["access"], readers=CHAT_READERS), "before": [], "after": []})
    if path == "/memory/brain/facets":
        return route.fulfill(json={"people": [], "chats": []})
    if route.request.method == "POST":
        body = route.request.post_data_json or {}
        posted.append((path, body))
        if path == "/memory/grants/preview":
            return route.fulfill(json={"add": ["all"], "remove": [], "lost": [], "roles_after": None,
                                       "people": ["Dana Whitfield"], "token": "tok-1"})
        return route.fulfill(json={"ok": True, "audit": 50})
    if path == "/memory/access/changes":
        return route.fulfill(json={"changes": [
            {"id": 42, "at": 1797000000, "action": "override", "kind": "fact", "about": "The deposit was paid from the personal account.", "mode": "owner", "undo": True},
            {"id": 40, "at": 1796990000, "action": "grants:role", "kind": "role", "about": "friend", "mode": "", "undo": False}]})
    if path == "/memory/fact/history":
        if q.get("id") != "fact-77":
            return route.fulfill(json={"history": [], "available": True})
        return route.fulfill(json={"available": True, "history": [
            {"id": "fact-70", "rel": "PREFERS", "fact": "Dana prefers the garden room.", "valid": "2026-10-01T00:00:00Z",
             "invalid": "2026-12-01T00:00:00Z", "expired": "", "learned": "", "current": False, "this": False},
            {"id": "fact-77", "rel": "PREFERS", "fact": "Dana prefers the main hall above 50 people.", "valid": "2026-12-01T00:00:00Z",
             "invalid": "", "expired": "", "learned": "", "current": True, "this": True}]})
    if path == "/memory/entity":
        return route.fulfill(json={"available": True, "found": True, "name": "Dana Whitfield", "labels": ["Person"],
                                   "summary": "Dana plans the spring offsite and books the venues."})
    if path == "/memory/reads":
        return route.fulfill(json={"reads": [
            {"at": 1797000000, "who": "Spring Offsite", "owner": False, "group": True, "chat": "c-00000000000a", "source": "recall", "request": None},
            {"at": 1796990000, "who": "Dana Whitfield", "owner": False, "group": False, "chat": "c-00000000000b", "source": "tool", "request": 12}]})
    if path == "/memory/grants":
        return route.fulfill(json={"kind": "role", "id": "friend", "held": ["groups"],
                                   "offer": [{"token": "all"}, {"token": "groups"}, {"token": "team:cobalt"},
                                             {"token": "chat:c-00000000000a", "name": "Spring Offsite"}]})
    return route.fulfill(status=404, json={"error": "not here"})


def check(cond, what, failures):
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        failures.append(what)


def main():
    failures = []
    with sync_playwright() as pw:
        try:
            browser = pw.webkit.launch()
        except Exception:  # noqa: BLE001
            browser = pw.chromium.launch()
        for width in (1440, 390):
            ctx = browser.new_context(viewport={"width": width, "height": 900})
            ctx.route("**/*", lambda r: r.continue_() if r.request.method in ("GET", "HEAD", "OPTIONS") else r.abort())
            ctx.route(re.compile(r".*/console/(api|events).*"), answer)
            page = ctx.new_page()
            page.goto(f"{FRONTEND}/console/memory")
            page.wait_for_selector("#ba-card", state="attached", timeout=15000)
            page.wait_for_timeout(600)

            def tab(name):       # Memory's parts are tabs; the reader picker is in its header, on every one of them
                page.locator(f"#memory [data-page-tab={name}]").click()
                page.wait_for_timeout(300)

            # A16: one reader's whole page, with nothing typed.
            texts = lambda: page.evaluate("[...document.querySelectorAll('#brain-host .part-bar, #memgraph-host .part-bar')].map(e => e.textContent.replace(/\\s+/g, ''))")
            bars = texts()
            check(as_of(last_asked("/memory/episodes")) == (None, None) and as_of(last_asked("/memory/graph")) == (None, None),
                  f"[{width}] A16 the owner's page asks with no reader", failures)
            check(page.locator("#ba-results .ba-fact").count() == 0, f"[{width}] A16 no View as list for the owner at rest", failures)
            n = len(asked)
            tab("access")
            page.select_option("#ba-reader", "person:p_dana")
            page.wait_for_selector("#ba-results .ba-fact", timeout=5000)
            page.wait_for_timeout(500)
            fresh = asked[n:]
            got = {p: q for p, q in fresh if p in ("/memory/episodes", "/memory/graph", "/memory/viewas")}
            check(as_of(got.get("/memory/episodes")) == ("person", "p_dana"), f"[{width}] A16 episodes asked as the reader {got.get('/memory/episodes')}", failures)
            check(as_of(got.get("/memory/graph")) == ("person", "p_dana"), f"[{width}] A16 graph asked as the reader {got.get('/memory/graph')}", failures)
            check(got.get("/memory/viewas") == {"kind": "person", "id": "p_dana"}, f"[{width}] A16 View as asked with no search {got.get('/memory/viewas')}", failures)
            check(page.locator("#ba-results .ba-fact").count() == 1 and page.locator("#brain-host [data-br-ep]").count() == 1,
                  f"[{width}] A16 the reader's list and episodes drawn", failures)
            check(page.locator(".ba-pick.is-as").count() == 1, f"[{width}] A16 the picker carries the mark", failures)
            check(texts() == bars, f"[{width}] A16 no words added to the title bars {bars} {texts()}", failures)
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"page-as-reader-{width}.png"), full_page=True)
            tab("files")
            page.wait_for_selector("#brain-host [data-br-file]", timeout=5000)
            check(as_of(last_asked("/memory/files")) == ("person", "p_dana"), f"[{width}] A16 files asked as the reader {last_asked('/memory/files')}", failures)
            # A reader who reads nothing: the dash in the list, the files and the graph.
            page.select_option("#ba-reader", "role:cobalt")
            page.wait_for_selector("#brain-host .br-none", timeout=5000)
            page.wait_for_selector("#mg-state.is-none", state="attached", timeout=5000)
            page.wait_for_timeout(300)
            check(page.locator("#brain-host .br-none").inner_text().strip() == "–" and page.locator("#mg-state").inner_text().strip() == "–",
                  f"[{width}] A16 nothing to read is the dash", failures)
            check(as_of(last_asked("/memory/files")) == ("role", "cobalt"), f"[{width}] A16 files read again for the new reader", failures)
            tab("episodes")
            # Back to the owner: the full page, and no View as list.
            n = len(asked)
            page.select_option("#ba-reader", "owner:")
            page.wait_for_selector("#brain-host [data-br-ep]", timeout=5000)
            page.wait_for_timeout(500)
            fresh = dict((p, q) for p, q in asked[n:] if p in ("/memory/episodes", "/memory/graph"))
            check(as_of(fresh.get("/memory/episodes")) == (None, None) and as_of(fresh.get("/memory/graph")) == (None, None),
                  f"[{width}] A16 the owner asks with no reader again {fresh}", failures)
            check(page.locator("#ba-results .ba-fact").count() == 0 and page.locator(".ba-pick.is-as").count() == 0
                  and page.locator("#mg-state.is-none").count() == 0, f"[{width}] A16 the full page again", failures)
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"page-as-owner-{width}.png"), full_page=True)
            # A3: the reader picker and a search as one reader.
            labels = page.eval_on_selector_all("#ba-reader optgroup", "els => els.map(e => e.label)")
            check(labels == ["People", "Roles", "Teams", "Group chats"], f"[{width}] A3 reader groups {labels}", failures)
            page.select_option("#ba-reader", "person:p_dana")
            tab("access")
            page.fill("#ba-q", "main hall")
            # The reader's list is already drawn with no search: wait for the search's own answer.
            for _ in range(50):
                if (last_asked("/memory/viewas") or {}).get("q") == "main hall":
                    break
                page.wait_for_timeout(100)
            page.wait_for_selector("#ba-results .ba-fact", timeout=5000)
            last = [q for p, q in asked if p == "/memory/viewas"][-1]
            check(last == {"kind": "person", "id": "p_dana", "q": "main hall"}, f"[{width}] A3 asked {last}", failures)
            check(page.locator("#ba-results .ba-fact .ba-mark.ba-chat").count() == 1, f"[{width}] A3 result marked", failures)
            if SHOTS:
                page.locator("#ba-card").screenshot(path=str(SHOTS / f"viewas-{width}.png"))
            # A1/A2: the graph's side panel.
            tab("graph")
            page.fill("#mg-search", "Dana")
            page.wait_for_timeout(500)
            page.locator("#mg-found [data-mg-pick]").first.click()
            page.wait_for_selector("#mg-side-body .mg-fact .ba-acc", timeout=8000)
            first = page.locator("#mg-side-body .mg-fact").first
            counts = first.locator(".ba-who").inner_text().split()
            check(counts == ["2", "1", "1"], f"[{width}] A1 counts {counts}", failures)
            words = first.locator(".ba-line").inner_text().strip()
            check(not re.search(r"[A-Za-z]", words), f"[{width}] A1 no words at rest ({words!r})", failures)
            check(not first.locator(".ba-fold-in").is_visible() or first.locator(".ba-fold").bounding_box()["height"] < 2,
                  f"[{width}] A2 names closed at rest", failures)
            first.locator(".ba-who").click()
            page.wait_for_timeout(450)
            names = first.locator(".ba-fold-in").inner_text()
            check(all(n in names for n in ("Dana Whitfield", "Marcus Webb", "friend", "Spring Offsite")), f"[{width}] A2 names open", failures)
            check(first.locator(".ba-fold").bounding_box()["height"] > 20, f"[{width}] A2 fold opened", failures)
            if SHOTS:
                page.locator("#mg-side").screenshot(path=str(SHOTS / f"graph-facts-{width}.png"))
            first.locator(".ba-who").click()
            page.wait_for_timeout(450)
            check(first.locator(".ba-fold").bounding_box()["height"] < 2, f"[{width}] A2 fold closed again", failures)
            # A14: history and the entity's summary.
            hist = first.locator(".ba-hist")
            first.locator(".ba-mark-btn").click()
            page.wait_for_selector("#mg-side-body .ba-hist", timeout=5000)
            check(hist.count() == 2 and first.locator(".ba-hist.is-current.is-this").count() == 1, f"[{width}] A14 history", failures)
            first.locator(".ba-mark-btn").click()
            page.wait_for_timeout(400)
            about = page.locator("#mg-side-body [data-mg-about]")
            check(about.count() == 1 and page.locator("#mg-about").bounding_box()["height"] < 2, f"[{width}] A14 summary closed at rest", failures)
            about.click()
            page.wait_for_timeout(450)
            check("books the venues" in page.locator("#mg-about").inner_text() and page.locator("#mg-about").bounding_box()["height"] > 20,
                  f"[{width}] A14 summary opens", failures)
            about.click()
            page.wait_for_timeout(400)
            # A13: shown to.
            seen = first.locator(".ba-seen")
            check(seen.count() == 1 and seen.inner_text().strip() == "3", f"[{width}] A13 shown count at rest", failures)
            check(page.locator("#mg-side-body .mg-fact").nth(1).locator(".ba-seen").count() == 0, f"[{width}] A13 no count when never shown", failures)
            seen.click()
            page.wait_for_selector("#mg-side-body .ba-read", timeout=5000)
            reads = first.locator(".ba-read").all_inner_texts()
            check(len(reads) == 2 and "Spring Offsite" in reads[0] and "Dana Whitfield" in reads[1], f"[{width}] A13 shown to {reads}", failures)
            check([q for p, q in asked if p == "/memory/reads"][-1] == {"fact": "fact-77", "limit": "40"}, f"[{width}] A13 asked for that fact", failures)
            if SHOTS:
                page.locator("#mg-side").screenshot(path=str(SHOTS / f"shown-{width}.png"))
            seen.click()
            page.wait_for_timeout(400)
            # A7..A10: the controls in the fold.
            fact_reads = len([1 for p, _ in asked if p == "/memory/graph/facts"])
            first.locator(".ba-who").click()
            page.wait_for_timeout(400)
            segs = first.locator(".ba-seg-btn").count()
            check(segs == 4, f"[{width}] A7 four access choices ({segs})", failures)
            first.locator('[data-ba-mode="owner"]').click()
            first.locator("[data-ba-save]").click()
            page.wait_for_timeout(600)
            check(posted and posted[-1] == ("/memory/access/set", {"target": "fact", "id": "fact-77", "mode": "owner", "team": "", "people": [], "chats": []}),
                  f"[{width}] A7 owner only sent {posted[-1] if posted else None}", failures)
            check(len([1 for p, _ in asked if p == "/memory/graph/facts"]) > fact_reads, f"[{width}] A7 panel read again", failures)
            first = page.locator("#mg-side-body .mg-fact").first
            first.locator(".ba-who").click()
            page.wait_for_timeout(400)
            first.locator('[data-ba-mode="readers"]').click()
            offered = first.locator("[data-ba-chip]").evaluate_all("els => els.map(e => e.dataset.baChip)")
            check(offered == ["people:p_dana", "people:p_marcus", "chats:c-00000000000a"], f"[{width}] A15 only the rule's readers offered {offered}", failures)
            check(first.locator('[data-ba-mode="team"]').is_disabled(), f"[{width}] A15 no team to narrow to", failures)
            first.locator('[data-ba-chip="people:p_marcus"]').click()
            first.locator('[data-ba-chip="chats:c-00000000000a"]').click()
            first.locator("[data-ba-save]").click()
            page.wait_for_timeout(600)
            check(posted[-1][1].get("mode") == "readers" and posted[-1][1].get("people") == ["p_marcus"] and posted[-1][1].get("chats") == ["c-00000000000a"],
                  f"[{width}] A8 named readers sent {posted[-1]}", failures)
            first = page.locator("#mg-side-body .mg-fact").first
            first.locator(".ba-who").click()
            page.wait_for_timeout(400)
            n = len(posted)
            first.locator("[data-ba-forget]").click()
            page.wait_for_timeout(200)
            check(len(posted) == n and "Forget?" in first.locator("[data-ba-forget]").inner_text(), f"[{width}] A9 first click only asks", failures)
            first.locator("[data-ba-forget]").click()
            page.wait_for_timeout(600)
            check(len(posted) == n + 1 and posted[-1] == ("/memory/access/forget", {"target": "fact", "id": "fact-77", "confirm": "forget"}),
                  f"[{width}] A9 forget confirmed {posted[-1]}", failures)
            second = page.locator("#mg-side-body .mg-fact").nth(1)
            check(second.locator(".ba-mark.is-pinned").count() == 1, f"[{width}] A10 override marked", failures)
            second.locator(".ba-mark-btn").click()
            page.wait_for_timeout(400)
            second.locator("[data-ba-undo]").click()
            page.wait_for_timeout(500)
            check(posted[-1] == ("/memory/access/undo", {"id": 41}), f"[{width}] A10 undo sent {posted[-1]}", failures)
            # A4: owner only.
            second = page.locator("#mg-side-body .mg-fact").nth(1)
            check(second.locator(".ba-mark.ba-owner").count() == 1 and second.locator(".ba-who").count() == 0, f"[{width}] A4 owner only", failures)
            # A11: the change list.
            tab("access")
            page.locator('[data-ba-pane="changes"]').click()
            page.wait_for_selector("#ba-pane .ba-change", timeout=5000)
            page.wait_for_timeout(400)
            check(page.locator("#ba-pane .ba-change").count() == 2 and page.locator("#ba-pane [data-ba-change-undo]").count() == 1,
                  f"[{width}] A11 change list", failures)
            if SHOTS:
                page.locator("#ba-card").screenshot(path=str(SHOTS / f"changes-{width}.png"))
            page.locator("#ba-pane [data-ba-change-undo]").click()
            page.wait_for_timeout(400)
            check(posted[-1] == ("/memory/access/undo", {"id": 42}), f"[{width}] A11 undo sent {posted[-1]}", failures)
            # A12: a role's grants.
            page.select_option("#ba-reader", "role:friend")
            page.wait_for_timeout(300)
            check(page.locator("#ba-grants-btn").is_visible(), f"[{width}] A12 grants button for a role", failures)
            page.locator("#ba-grants-btn").click()
            page.wait_for_selector("#ba-pane [data-ba-grant]", timeout=5000)
            page.locator('#ba-pane [data-ba-grant="all"]').click()
            page.locator("#ba-pane [data-ba-grants-review]").click()
            page.wait_for_selector("#ba-pane [data-ba-grants-apply]", timeout=5000)
            check(posted[-1] == ("/memory/grants/preview", {"kind": "role", "id": "friend", "grants": ["groups", "all"]}), f"[{width}] A12 preview {posted[-1]}", failures)
            if SHOTS:
                page.wait_for_timeout(400)
                page.locator("#ba-card").screenshot(path=str(SHOTS / f"grants-{width}.png"))
            page.locator("#ba-pane [data-ba-grants-apply]").click()
            page.wait_for_timeout(500)
            check(posted[-1] == ("/memory/grants/apply", {"kind": "role", "id": "friend", "grants": ["groups", "all"], "token": "tok-1"}), f"[{width}] A12 apply {posted[-1]}", failures)
            # A5: an opened episode says who reads it.
            tab("episodes")
            page.locator("#brain-host [data-br-ep]").first.click()
            page.wait_for_selector("#br-side-body .ba-acc", timeout=8000)
            check(page.locator("#br-side-body .ba-acc .ba-mark.ba-chat").count() == 1, f"[{width}] A5 episode read by", failures)
            if SHOTS:
                page.wait_for_timeout(400)
                page.locator("#br-side").screenshot(path=str(SHOTS / f"episode-{width}.png"))
            # A6: nothing scrolls sideways.
            over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(over <= 0, f"[{width}] A6 no sideways scroll ({over})", failures)
            ctx.close()
        browser.close()
    print("PASS" if not failures else f"FAILED: {len(failures)}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
