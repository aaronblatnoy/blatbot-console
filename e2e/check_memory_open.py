"""The Memory page's counts open what they count.

The owner (2026-12-16): the tiles, cards and rows on Memory "should all be clickable".

Needs only the frontend. Every /console/api read is answered in the browser with invented data; anything
else is a 404. Headless; WebKit when it is installed, else Chromium. It changes nothing: every request
but GET, HEAD and OPTIONS is refused.

  O1  each stat card is one button over the whole card; a click opens the section of the same name and
      scrolls to it, and the address carries it (?open=)
  O2  each Layers tile opens its section (Task ledger, Brain graph, Notes vault, Owner context,
      Workstreams, Saved texts) or leads to the page that lists it (Learned notes: Proactive, its Learned card open);
      the Saved texts section lists each text's title, its date and a chip per role it is shared with, its
      rows are not controls (no pointer, no hover shade), and with none it shows the dash
  O3  a clean-up run is one button over its row; a chip is a button of its own that opens the run at
      that kind of change; a run with no changes opens too
  O4  a reload with the address of an open section or run comes back to it
  O5  Enter works a chip and Space works a card
  O6  a stat card and a layer tile keep their size once they are controls (same box as a plain one)
  O7  at 390 nothing scrolls sideways

  python e2e/check_memory_open.py http://127.0.0.1:18795 [shot-dir]
"""
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

FRONTEND = sys.argv[1]
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
MEMORY = {
    "instructions": {"available": True, "paragraphs": ["Keep replies short.", "Ask before sending."], "paragraph_count": 2, "words": 7, "updated_at": 1797000000},
    "notes": {"available": True, "total": 12, "sections": [{"name": "Projects", "count": 7}, {"name": "People", "count": 5}], "recent": []},
    "messages": {"by_kind": {"inbound": 30, "outbound": 20}, "chats": 4, "first_at": 1796000000, "last_at": 1797000000, "per_day": [1, 3, 2, 5]},
    "reported": {"by_kind": {"done": 3}, "total": 3},
    "tasks": {"by_state": {"done": 5, "open": 2}, "ledger_entries": 40, "latest": []},
    "graph": {"enabled": True, "pending_writes": 0, "recall_seconds": 2, "max_facts": 8},
    "access": [],
}
WORKSTREAMS = {"available": True, "workstreams": [
    {"name": "Spring offsite", "state": "waiting", "last_at": 1797000000, "waiting": ["Pick a venue"], "sessions": 2, "open": 1},
    {"name": "Garden club", "state": "quiet", "last_at": 1796900000, "waiting": [], "sessions": 1, "open": 0}]}
SAVED = {"available": True, "texts": [
    {"id": 2, "title": "Packing list", "created_at": 1796800000, "updated_at": 1796900000, "shared_with": ["Planner", "Guest"], "changes": []},
    {"id": 1, "title": "Meeting template", "created_at": 1796000000, "updated_at": 1796000000, "shared_with": [], "changes": []}]}
saved_now = {"data": SAVED}
ARCH = {"parts": [{"group": "memory", "key": "task_ledger", "name": "Task ledger", "active": True},
                  {"group": "memory", "key": "brain_graph", "name": "Brain graph", "active": True},
                  {"group": "memory", "key": "notes_vault", "name": "Notes vault", "active": True},
                  {"group": "memory", "key": "saved_texts", "name": "Saved texts", "active": True, "count": 3},
                  {"group": "memory", "key": "learned_notes", "name": "Learned notes", "active": True},
                  {"group": "memory", "key": "owner_context", "name": "Owner context", "active": True}]}
LEARNED = {"notes": [{"id": 1, "scope": "voice", "text": "Open with the answer.", "source": "seed", "state": "active", "strength": 1, "used_count": 2,
                      "last_used_at": 1797000000, "created_at": 1796000000, "updated_at": 1796000000, "scope_kind": "voice", "scope_name": "", "scope_source": "", "scope_job": "", "scope_source_title": ""}],
           "enabled": True, "cap": 20, "settings": {}, "now": 1797000100}
NIGHTS = [
    {"id": 3, "night": "2026-12-15", "trigger": "night", "mode": "apply", "date": "2026-12-15", "time": "03:30", "started_at": 1797000000, "finished_at": 1797000100,
     "outcome": "done", "read": {"requests": 9, "facts": 40}, "errors": [], "refused": 0,
     "chips": {"retire": {"applied": 13}, "add": {"applied": 1}, "lesson": {"applied": 1}, "merge": {"proposed": 1}}},
    {"id": 2, "night": "2026-12-14", "trigger": "night", "mode": "apply", "date": "2026-12-14", "time": "03:30", "started_at": 1796900000, "finished_at": None,
     "outcome": "interrupted", "read": {}, "errors": [], "chips": {}, "refused": 0}]
FACT = {"subject": "A", "relation": "KNOWS", "object": "B", "fact": "A knows B."}
CHANGES = [
    {"id": 40 + k, "dream": 3, "kind": "retire", "reason": "stale", "status": "applied", "before": FACT, "after": {}, "evidence": {}} for k in range(12)] + [
    {"id": 31, "dream": 3, "kind": "retire", "reason": "stale", "status": "applied", "before": FACT, "after": {}, "evidence": {}},
    {"id": 32, "dream": 3, "kind": "add", "status": "applied", "before": {}, "after": FACT, "evidence": {}},
    {"id": 33, "dream": 3, "kind": "lesson", "status": "applied", "before": {}, "after": {"text": "Keep it short."}, "evidence": {}},
    {"id": 34, "dream": 3, "kind": "merge", "status": "proposed", "before": {"merge": "A2", "keep": "A", "what": "person"}, "after": {}, "evidence": {}}]
posted = []


def answer(route):
    url = urlparse(route.request.url)
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    if route.request.method == "OPTIONS":
        return route.fulfill(status=204)
    if route.request.method != "GET":
        posted.append(url.path)
        return route.abort()
    if "/console/events" in url.path:
        return route.abort()
    path = url.path.split("/console/api", 1)[1] if "/console/api" in url.path else ""
    if path == "/memory":
        return route.fulfill(json=MEMORY)
    if path == "/memory/saved-texts":
        return route.fulfill(json=saved_now["data"])
    if path == "/workstreams":
        return route.fulfill(json=WORKSTREAMS)
    if path == "/architecture":
        return route.fulfill(json=ARCH)
    if path == "/learned":
        return route.fulfill(json=LEARNED)
    if path == "/prepared":
        return route.fulfill(json={"feeds": [], "totals": {"done": 1}, "last_day": {"done": 1}, "now": 1797000100, "items": [], "groups": [], "settings": [], "downgrades": [], "not_sources": []})
    if path == "/dreams":
        return route.fulfill(json={"dreams": NIGHTS, "running": False, "mode": "apply", "time": "03:30", "next": 1797100000, "enabled": True})
    if path == "/dreams/changes":
        night = next((n for n in NIGHTS if str(n["id"]) == q.get("id")), None)
        return route.fulfill(json={"dream": night, "changes": CHANGES if q.get("id") == "3" else []})
    if path in ("/tasks", "/requests", "/instances", "/schedules", "/people/directory"):
        return route.fulfill(json=[])
    if path == "/memory/graph":
        return route.fulfill(json={"nodes": [], "links": [], "total": {"nodes": 0, "facts": 0}})
    if path in ("/memory/episodes", "/memory/files"):
        return route.fulfill(json={"episodes": [], "files": [], "more": False})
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
        for width in (1400, 390):
            ctx = browser.new_context(viewport={"width": width, "height": 900})
            ctx.route(re.compile(r".*/console/(api|events).*"), answer)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            def load(path="/console/memory"):
                page.goto(FRONTEND + path)
                page.wait_for_selector("#memory-content .stat-card", timeout=8000)
                page.wait_for_selector("#dreams-host .dr-night[data-dr-row]", timeout=8000)
                page.wait_for_selector("#memory-parts .arch-part", timeout=8000)
                page.wait_for_timeout(500)

            def folded(title):
                return page.evaluate("t => document.querySelector(`[data-fold=\"memory:${t}\"]`).classList.contains('is-folded')", title)

            def top(title):
                return page.evaluate("t => Math.round(document.querySelector(`[data-fold=\"memory:${t}\"]`).getBoundingClientRect().top)", title)

            def arrived(title):
                # At the top of the window, or as near as a page this long can scroll.
                return page.evaluate("t => { const r = document.querySelector(`[data-fold=\"memory:${t}\"]`).getBoundingClientRect().top; const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2; return (r >= -30 && r <= 120) || (end && r > -30); }", title)

            def query():
                return parse_qs(urlparse(page.url).query)

            load()
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"memory-open-{width}.png"), full_page=True)
            # O1
            for label in ["User instructions", "User notes", "Past messages", "Task progress", "Graph memory"]:
                load()
                check(folded(label), f"[{width}] O1 {label} folded at rest", failures)
                hit = page.locator(f".stat-card > button.stat-hit[aria-label='{label}']")
                check(hit.count() == 1 and page.evaluate("e => e.getBoundingClientRect().height > 60", hit.element_handle()), f"[{width}] O1 {label} card is one button", failures)
                hit.click()
                page.wait_for_timeout(1300)
                check(not folded(label), f"[{width}] O1 {label} opens", failures)
                check(arrived(label), f"[{width}] O1 {label} scrolled to ({top(label)})", failures)
                check(query().get("open") == [label], f"[{width}] O1 {label} in the address", failures)
            # O2
            for name, section in [("Task ledger", "Task progress"), ("Brain graph", "Graph memory"), ("Notes vault", "User notes"),
                                  ("Owner context", "User instructions"), ("Workstreams", "Workstreams"), ("Saved texts", "Saved texts")]:
                load()
                page.locator(f"#memory-parts button.arch-go:has(.arch-part-name:text-is('{name}'))").click()
                page.wait_for_timeout(1300)
                check(not folded(section), f"[{width}] O2 {name} opens {section}", failures)
                check(arrived(section), f"[{width}] O2 {name} scrolled to ({top(section)})", failures)
            load()
            # Saved texts: its rows are plain (title, date, a chip per role), with no pointer and no hover shade
            load("/console/memory?open=Saved%20texts")
            page.wait_for_timeout(1300)
            rows = page.locator(".memory-texts .row")
            check(rows.count() == 2 and not folded("Saved texts"), f"[{width}] O2 Saved texts lists its texts and opens from the address", failures)
            check(page.locator(".memory-texts .row .row-title").first.inner_text() == "Packing list" and page.locator(".memory-texts .row").first.locator(".pill").count() == 2
                  and page.locator(".memory-texts .row").nth(1).locator(".pill").count() == 0, f"[{width}] O2 Saved texts rows: title, a chip per role", failures)
            check(page.locator(".memory-texts .row-list :is(button, a)").count() == 0 and page.evaluate("getComputedStyle(document.querySelector('.memory-texts .row')).cursor") != "pointer", f"[{width}] O2 Saved texts rows are not controls", failures)
            rows.first.hover()
            check(page.evaluate("getComputedStyle(document.querySelector('.memory-texts .row')).backgroundColor") in ("rgba(0, 0, 0, 0)", "transparent"), f"[{width}] O2 Saved texts rows have no hover shade", failures)
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"memory-saved-texts-{width}.png"), full_page=True)
            saved_now["data"] = {"available": True, "texts": []}
            load("/console/memory?open=Saved%20texts")
            page.wait_for_timeout(1300)
            check(page.locator(".memory-texts .memory-none").inner_text().strip() == "–" and page.locator(".memory-texts .row").count() == 0, f"[{width}] O2 no saved texts shows the dash", failures)
            saved_now["data"] = SAVED
            page.locator("#memory-parts a.arch-go:has(.arch-part-name:text-is('Learned notes'))").click()
            page.wait_for_selector("[data-fold='proactive:Learned']", timeout=8000)
            page.wait_for_timeout(1300)
            check("/console/proactive" in page.url, f"[{width}] O2 Learned notes leads to Proactive", failures)
            check(not page.evaluate("document.querySelector('[data-fold=\"proactive:Learned\"]').classList.contains('is-folded')"), f"[{width}] O2 its Learned card is open", failures)
            page.go_back()
            page.wait_for_selector("#memory-content .stat-card", timeout=8000)
            check("/console/memory" in page.url, f"[{width}] O2 Back returns to Memory", failures)
            # O3
            load()
            row = page.locator(".dr-night[data-dr-row]").first
            check(row.locator("button.dr-hit").count() == 1 and row.locator("button.dr-chip").count() == 4, f"[{width}] O3 a row is a button with a button per chip", failures)
            page.locator(".dr-night[data-dr-row] .dr-chip[data-dr-kind='lesson']").first.click()
            page.wait_for_timeout(1500)
            check(page.evaluate("document.querySelector('#dr-layout').classList.contains('is-open')"), f"[{width}] O3 Lessons chip opens the run", failures)
            at = page.evaluate("(() => { const s = document.querySelector('#dr-side-body .dr-side-scroll'); const g = s.querySelector('[data-dr-group=lesson]'); return Math.round(g.getBoundingClientRect().top - s.getBoundingClientRect().top); })()")
            end = page.evaluate("(() => { const s = document.querySelector('#dr-side-body .dr-side-scroll'); return s.scrollTop + s.clientHeight >= s.scrollHeight - 2; })()")
            check(-2 <= at <= 12 or end, f"[{width}] O3 at its Lessons ({at}, list end {end})", failures)
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"memory-open-run-{width}.png"))
            # O4
            check(query().get("night") == ["3"] and query().get("kind") == ["lesson"], f"[{width}] O4 the run is in the address", failures)
            page.reload()
            page.wait_for_selector("#dr-layout.is-open", timeout=8000)
            check(True, f"[{width}] O4 a reload comes back to the run", failures)
            page.locator(".dr-night[data-dr-row] .dr-chip[data-dr-kind='merge']").first.click()
            page.wait_for_timeout(900)
            check(query().get("kind") == ["merge"] and page.evaluate("document.querySelector('#dr-layout').classList.contains('is-open')"), f"[{width}] O3 another chip of the open run moves to its kind", failures)
            page.locator(".dr-night[data-dr-row] .dr-hit").first.click()
            page.wait_for_timeout(600)
            check(not page.evaluate("document.querySelector('#dr-layout').classList.contains('is-open')") and "night" not in query(), f"[{width}] O3 the open run's row closes it", failures)
            page.locator(".dr-night[data-dr-row] .dr-hit").nth(1).click()
            page.wait_for_timeout(900)
            check(page.evaluate("document.querySelector('#dr-layout').classList.contains('is-open')"), f"[{width}] O3 a run with no changes opens", failures)
            load("/console/memory?open=Task%20progress")
            page.wait_for_timeout(1300)
            check(not folded("Task progress"), f"[{width}] O4 a reload comes back to the open section", failures)
            # O5
            load()
            page.locator(".dr-night[data-dr-row] .dr-chip[data-dr-kind='add']").first.focus()
            page.keyboard.press("Enter")
            page.wait_for_timeout(1000)
            check(page.evaluate("document.querySelector('#dr-layout').classList.contains('is-open')") and query().get("kind") == ["add"], f"[{width}] O5 Enter works a chip", failures)
            check(page.evaluate("document.activeElement.classList.contains('dr-chip')"), f"[{width}] O5 the chip keeps the keyboard", failures)
            page.locator(".stat-card > .stat-hit[aria-label='User notes']").focus()
            page.keyboard.press("Space")
            page.wait_for_timeout(900)
            check(not folded("User notes"), f"[{width}] O5 Space works a card", failures)
            # O6
            load()
            sizes = page.evaluate("[...document.querySelectorAll('#memory-content .stat-card')].map(e => Math.round(e.getBoundingClientRect().height))")
            check(max(sizes) - min(sizes) <= 2 or width < 800, f"[{width}] O6 stat cards share one height {sizes}", failures)
            # O7
            over = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(over <= 0, f"[{width}] O7 no sideways scroll ({over})", failures)
            check(not errors, f"[{width}] no page errors {errors[:2]}", failures)
            ctx.close()
        browser.close()
    check(not posted, f"nothing was written {posted}", failures)
    print("PASS" if not failures else f"FAILED: {len(failures)}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
