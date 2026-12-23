"""The Memory page's counts open what they count.

The owner (2026-12-16): the tiles, cards and rows on Memory "should all be clickable".

Needs only the frontend. Every /console/api read is answered in the browser with invented data; anything
else is a 404. Headless; WebKit when it is installed, else Chromium. It changes nothing: every request
but GET, HEAD and OPTIONS is refused.

  O1  each stat figure is one button over the whole card; a click opens the section of the same name and
      scrolls to it, and the address carries it (?open=)
  O2  each Layers tile opens its section (Task ledger, Brain graph, Notes vault, Owner context,
      Workstreams) or leads to the page that lists it (Learned notes: Proactive, its Learned card open);
      there is no Saved texts tile or section, even when the gateway still lists the layer with a count
      and still answers the old saved-texts read (it is never asked)
  O2b an exact text (episode kind "text") is listed in the Episodes with its kind's name, its title as the
      line and the owner's mark; it opens, shows its title, its words unchanged (line breaks kept) and a
      chip per role it is shared with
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
TEXT_WORDS = "Dear guest,\n\n  Doors open at six.\nBring nothing."
# The shape the gateway sends for this kind (gate/episodes.py from_text): the title in `subject` and `line`, the roles in `shared`.
TEXT_EP = {"id": "t-7", "graph": "text-7", "kind": "text", "subject": "Welcome note", "who": {"name": "Sam Owner", "role": "owner"},
           "where": {"label": "", "channel": "", "chat": "", "group": False}, "place": "", "at": 1796900000,
           "line": "Welcome note", "withheld": False, "files": 0, "retired": False,
           "shared": [{"role": "Planner", "chat": "", "by": "", "at": 1796900100, "via": "role"},
                      {"role": "Guest", "chat": "", "by": "", "at": 1796900200, "via": "role"}]}
asked = []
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
    asked.append(path)
    if path == "/memory/episodes":
        return route.fulfill(json={"episodes": [TEXT_EP], "next": ""})
    if path == "/memory/episode":
        return route.fulfill(json={"episode": dict(TEXT_EP, text=TEXT_WORDS, files=[], facts=[]), "before": [], "after": []})
    if path == "/memory/brain/facets":
        return route.fulfill(json={"people": [], "chats": []})
    if path == "/memory/files":
        return route.fulfill(json={"files": [], "next": ""})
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
                page.wait_for_selector("#memory-content .fig", timeout=8000)
                page.wait_for_selector("#dreams-host .dr-night[data-dr-row]", timeout=8000)
                page.wait_for_selector("#memory-parts .arch-part", timeout=8000)
                page.wait_for_timeout(500)

            def folded(title):
                return page.evaluate("t => document.querySelector(`[data-fold=\"memory:${t}\"]`).classList.contains('is-folded')", title)

            def top(title):
                return page.evaluate("t => Math.round(document.querySelector(`[data-fold=\"memory:${t}\"]`).getBoundingClientRect().top)", title)

            def arrived(title):
                # At the top of the window, or as near as a page this long can scroll.
                return page.evaluate("t => { const r = document.querySelector(`[data-fold=\"memory:${t}\"]`).getBoundingClientRect().top; const m = document.querySelector('main'); const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2 && m.scrollTop + m.clientHeight >= m.scrollHeight - 2; return (r >= -30 && r <= 120) || (end && r > -30); }", title)

            def query():
                return parse_qs(urlparse(page.url).query)

            load()
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"memory-open-{width}.png"), full_page=True)
            # O1
            for label in ["User instructions", "User notes", "Past messages", "Task progress", "Graph memory"]:
                load()
                check(folded(label), f"[{width}] O1 {label} folded at rest", failures)
                hit = page.locator(f"#memory-content button.fig[data-open-section='{label}']")
                check(hit.count() == 1 and page.evaluate("e => e.getBoundingClientRect().height >= 28", hit.element_handle()), f"[{width}] O1 {label} figure is one button", failures)
                hit.click()
                page.wait_for_timeout(1300)
                check(not folded(label), f"[{width}] O1 {label} opens", failures)
                check(arrived(label), f"[{width}] O1 {label} scrolled to ({top(label)})", failures)
                check(query().get("open") == [label], f"[{width}] O1 {label} in the address", failures)
            # O2
            for name, section in [("Task ledger", "Task progress"), ("Brain graph", "Graph memory"), ("Notes vault", "User notes"),
                                  ("Owner context", "User instructions"), ("Workstreams", "Workstreams")]:
                load()
                page.locator(f"#memory-parts button.arch-go:has(.arch-part-name:text-is('{name}'))").click()
                page.wait_for_timeout(1300)
                check(not folded(section), f"[{width}] O2 {name} opens {section}", failures)
                check(arrived(section), f"[{width}] O2 {name} scrolled to ({top(section)})", failures)
            load()
            # The Saved texts tile and section are gone, whatever the gateway still lists
            load()
            check(page.locator("#memory-parts .arch-part-name:text-is('Saved texts')").count() == 0 and page.locator("#memory-parts .arch-part").count() == 6,
                  f"[{width}] O2 no Saved texts tile ({page.locator('#memory-parts .arch-part').count()} tiles)", failures)
            check(page.locator("[data-fold='memory:Saved texts'], .memory-texts").count() == 0, f"[{width}] O2 no Saved texts section", failures)
            check("/memory/saved-texts" not in asked, f"[{width}] O2 the saved-texts read is never asked", failures)
            cols = page.evaluate("[...document.querySelectorAll('#memory-parts .arch-part')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; })")
            first = [c[0] for c in cols if c[1] == cols[0][1]]
            gaps = {first[i + 1] - first[i] for i in range(len(first) - 1)}
            check(all(c[0] in first for c in cols) and (not gaps or max(gaps) - min(gaps) <= 2) and len({c[2] for c in cols}) == 1 and (len(first) == 4 if width > 800 else len(first) == 1),
                  f"[{width}] O2 the tiles keep their columns and spacing, no gap {cols}", failures)
            if SHOTS:
                page.locator("#memory-parts").scroll_into_view_if_needed()
                page.screenshot(path=str(SHOTS / f"layers-{width}.png"), full_page=False)
            # O2b an exact text is an ordinary episode
            page.wait_for_selector("#br-list .br-row", timeout=8000)
            row = page.locator("#br-list .br-row[data-br-ep='t-7']")
            check(row.count() == 1 and row.locator(".br-who").inner_text().strip() == "Exact text" and row.locator(".br-line").inner_text().strip() == "Welcome note"
                  and row.locator(".br-mark.is-owner").count() == 1, f"[{width}] O2b an exact text is listed: its kind, its title, the owner's mark", failures)
            row.scroll_into_view_if_needed()
            if SHOTS:
                page.locator("#brain-host").screenshot(path=str(SHOTS / f"episodes-{width}.png"))
            row.click()
            page.wait_for_selector("#br-side-body .br-words", timeout=8000)
            page.wait_for_timeout(900)
            check(page.locator("#br-side-body .br-subject").inner_text().strip() == "Welcome note", f"[{width}] O2b the opened text shows its title", failures)
            check(page.evaluate("document.querySelector('#br-side-body .br-text').textContent") == TEXT_WORDS
                  and page.evaluate("getComputedStyle(document.querySelector('#br-side-body .br-text')).whiteSpace") == "pre-wrap",
                  f"[{width}] O2b its words are unchanged, line breaks kept", failures)
            check([t.strip() for t in page.locator("#br-side-body .br-shares .pill").all_inner_texts()] == ["Planner", "Guest"], f"[{width}] O2b a chip per role it is shared with", failures)
            if SHOTS:
                page.screenshot(path=str(SHOTS / f"text-episode-{width}.png"), full_page=(width < 800))
            page.locator("#memory-parts a.arch-go:has(.arch-part-name:text-is('Learned notes'))").click()
            page.wait_for_selector("#prep-tabs [data-prep-tab=learned]", timeout=8000)
            page.wait_for_timeout(1300)
            check("/console/proactive" in page.url, f"[{width}] O2 Learned notes leads to Proactive", failures)
            check(page.locator("#prep-tabs [data-prep-tab=learned]").get_attribute('aria-pressed') == 'true', f"[{width}] O2 its Learned tab is the one shown", failures)
            page.go_back()
            page.wait_for_selector("#memory-content .fig", timeout=8000)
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
            page.locator("#memory-content button.fig[data-open-section='User notes']").focus()
            page.keyboard.press("Space")
            page.wait_for_timeout(900)
            check(not folded("User notes"), f"[{width}] O5 Space works a card", failures)
            # O6
            load()
            sizes = page.evaluate("[...document.querySelectorAll('#memory-content .fig')].map(e => Math.round(e.getBoundingClientRect().height))")
            check(max(sizes) - min(sizes) <= 2 or width < 800, f"[{width}] O6 the figures share one height {sizes}", failures)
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
