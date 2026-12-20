"""Launches a real console backend for the e2e check.

Imports the ACTUAL console package from the backend working copy (inkbox_claude.console
and inkbox_claude.gate) and mounts its real routes via routes.register(app, gateway) --
no bypass, no test switch added to that package. The gate/tailnet/cors checks in
access.py run exactly as they do in production; this script only supplies a throwaway
Store (temp-dir sqlite file) and a minimal stand-in "gateway" object with the handful of
attributes routes.py/api.py read (`sessions.store`, `sessions.decide_request`,
`_console_started_at`, `_public_url`, `_tunnel`, `inkbox_directory_client`).

Binds to 0.0.0.0 on a fixed port so the SAME listener is reachable both at this box's
Tailscale address (exercising the real tailnet_gate allow path) and at 127.0.0.1
(exercising the real tailnet_gate deny path -> 404), without weakening access.py at all.
"""

from __future__ import annotations

import asyncio
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, Iterable, List

BACKEND_REPO = Path(os.environ.get("E2E_BACKEND_REPO", str(Path.home() / "blatbot/app")))
sys.path.insert(0, str(BACKEND_REPO))

import fixture_instance  # noqa: E402

fixture_instance.apply(BACKEND_REPO)

from aiohttp import web  # noqa: E402

from inkbox_claude.console import routes  # noqa: E402
from inkbox_claude.gate.schedules import ScheduleService  # noqa: E402
from inkbox_claude.gate.store import Store  # noqa: E402


class FakeDirectoryClient:
    """Implements the InkboxDirectoryClient protocol (sync.py) with made-up people
    across several channels. Never touches the real Inkbox API."""

    def imessage_conversations(self) -> Iterable[Dict[str, Any]]:
        return [
            {"handle": "+15550001111", "name": "Priya Nair", "last_seen": time.time() - 3600},
            {"handle": "+15550002222", "name": "Marcus Webb", "last_seen": time.time() - 86400},
        ]

    def sms_threads(self) -> Iterable[Dict[str, Any]]:
        return [
            {"handle": "+15550003333", "name": "Dana Ruiz", "last_seen": time.time() - 7200},
        ]

    def email_threads(self) -> Iterable[Dict[str, Any]]:
        return [
            {"handle": "jordan.kim@example.com", "name": "Jordan Kim", "last_seen": time.time() - 1800},
            {"handle": "sofia.alvarez@example.org", "name": "Sofia Alvarez", "last_seen": time.time() - 500000},
        ]

    def calls(self) -> Iterable[Dict[str, Any]]:
        return [
            {"handle": "+15550004444", "name": "", "last_seen": time.time() - 10000},
        ]

    def contacts(self) -> Iterable[Dict[str, Any]]:
        return [
            {"handle": "liam.oconnor@example.net", "name": "Liam O'Connor", "last_seen": time.time() - 200000},
        ]


class FakeSessionManager:
    """Minimal stand-in for GateSessionManager: the console only ever reaches it
    through `.store` and `.decide_request`. Mirrors the real decision state machine
    just enough to exercise the API (pending -> approved/rejected), without running
    any actual Claude Code work."""

    def __init__(self, store: Store) -> None:
        self.store = store

    async def decide_request(self, request_id: int, decision: str, *, actor: str = "owner",
                              source: str = "console", note: str = "") -> Dict[str, Any]:
        req = self.store.get_request(int(request_id))
        if req is None:
            return {"ok": False, "error": f"no request #{request_id}", "state": ""}
        if req.state != "pending":
            return {"ok": False, "error": f"#{req.id} is already {req.state}", "state": req.state}
        d = (decision or "").strip().lower()
        if d == "yes":
            self.store.set_state(req.id, "approved")
            return {"ok": True, "state": "approved", "error": ""}
        if d == "no":
            self.store.set_state(req.id, "rejected")
            return {"ok": True, "state": "rejected", "error": ""}
        if d == "edit":
            if not note.strip():
                return {"ok": False, "error": "an edit needs instructions", "state": req.state}
            self.store.revise_prompt(req.id, f"{req.prompt}\n\n--- NOTE ---\n{note.strip()}")
            return {"ok": True, "state": "pending", "error": ""}
        return {"ok": False, "error": f"unknown decision {decision!r}", "state": req.state}

    async def send_to_approver(self, text: str) -> None:
        """ScheduleService.propose()/edit() tells the owner a schedule needs a decision.
        No real send in this harness -- the api.create_schedule/edit_schedule path
        under test only needs this to exist and not raise."""
        return None


class FakeGateway:
    """The handful of attributes routes.py/api.py read off `request.app["console.gateway"]`."""

    def __init__(self, store: Store, db_path: str = "") -> None:
        self.sessions = FakeSessionManager(store)
        self.inbox = None
        # api.create_schedule/edit_schedule/schedule_action read manager.schedules off the
        # same object routes.py calls `_manager(request)` -- which is request.app's
        # console.gateway.sessions -- so the ScheduleService has to hang off `.sessions`,
        # not off the gateway itself.
        self.sessions.schedules = ScheduleService(self.sessions)
        self.inkbox_directory_client = FakeDirectoryClient()
        self._console_started_at = time.time()
        self._public_url = ""  # no public tunnel in this harness
        self._tunnel = None

    async def _inbox_or_direct(self, chat_id: str, source: str, source_event_id: str,
                               mode: str, body: str, meta: Dict[str, Any]) -> str:
        """The gateway's intake for the owner typing in the console: the REAL inbox (durable events, one
        worker per lane, done or failed per turn), with a made-up owner session standing in for the gateway's
        own (which has its own tests). The stand-in does what the gateway does with a console turn: puts the
        inbound on the session's task (the named one, a new one in the named workstream, or a new one), and
        writes a reply to the outbox with surface Console. Nothing is delivered on any real channel."""
        if self.inbox is None:
            from inkbox_claude.gate import workstreams as ws
            from inkbox_claude.gate.inbox import Inbox
            store = self.sessions.store

            class OwnerSession:
                async def handle_inbound(self, text, mode_, meta_, raise_errors=False):
                    if "FAILTURN" in text:
                        raise RuntimeError("the made-up turn failed")
                    task = store.get_task(int(meta_["console_task"])) if meta_.get("console_task") else None
                    if task is None:
                        task = store.create_task(" ".join(text.split())[:60])
                        if meta_.get("console_workstream"):
                            ws.set_task(store, task["id"], meta_["console_workstream"], "owner")
                    store.task_event(task["id"], "inbound", text, chat_id="owner", mode="console")
                    store.add_message("owner", "inbound", text, "console")
                    reply = f"Working on it: {' '.join(text.split())[:80]}"
                    store.add_message("owner", "outbound", reply, "console")
                    row = store.add_outbox("owner", "console:owner", "console", reply, {}, "reply")
                    store.set_outbox_state(row, "sent")
                    store.task_event(task["id"], "done", f"{task['title']} -> Finished the work.", chat_id="owner")

            session = OwnerSession()
            self.inbox = Inbox(store, lambda cid, m, meta_: session, lambda ev: "owner", None, None)
        return self.inbox.submit(chat_id, source, source_event_id, mode, body, meta)


def _seed(store: Store) -> None:
    """Made-up roles, people, requests, and tasks so every console page has content."""
    store.set_role("ops", ["inbox_read", "email_send"], note="Day-to-day operations")
    store.set_role("read-only", ["inbox_read"], note="Can see, cannot act")

    store.set_trust("priya.nair@example.com", person="Priya Nair", role="ops",
                     scopes=[], note="Ops lead")
    store.set_trust("+15550002222", person="Marcus Webb", role="read-only",
                     scopes=[], note="")
    # A person holds roles only (gateway #257): Dana has no role of her own and no grants of her own.
    store.set_trust("dana.ruiz@example.com", person="Dana Ruiz", role="",
                     scopes=[], note="No role of her own")

    sam = store.create_person(display="Sam Parker", role="read-only", scopes=[], note="Sample record")
    store.upsert_contact("email", "sam@example.com", person_id=sam["id"], source="seed")
    store.upsert_contact("phone", "5550100001", person_id=sam["id"], source="seed")
    other = store.create_person(display="Alex Morgan", role="ops", scopes=[], note="Other sample")
    store.upsert_contact("email", "alex@example.com", person_id=other["id"], source="seed")
    store.upsert_contact("email", "unassigned@example.com", source="seed")

    task = store.create_task("Investigate email bounce", participants=["priya.nair@example.com"])
    task_id = task["id"]
    store.task_event(task_id, "note", "Created by e2e seed data", chat_id="seed-chat")

    store.create_request(
        chat_id="seed-chat-1", sender="priya.nair@example.com", sender_name="Priya Nair",
        mode="email", subject="Resend the October invoice",
        original_message="Can you resend the October invoice to billing@example.com?",
        summary="Resend October invoice to billing@example.com", scopes=["email_send"],
        prompt="Resend the October invoice to billing@example.com", state="pending",
        task_id=task_id,
    )
    store.create_request(
        chat_id="seed-chat-2", sender="+15550002222", sender_name="Marcus Webb",
        mode="sms", subject="Check order status",
        original_message="What's the status of order #4821?",
        summary="Look up order #4821 status", scopes=["inbox_read"],
        prompt="Look up order #4821 status", state="done",
        task_id=task_id,
    )

    store.set_setting("GATE_CONFIRM_SENDS", "true")

    # Workstreams (gate/workstreams.py): two made-up lines of work, each with sessions and a thread
    # whose messages came through two different chats. Skipped against a backend without them.
    try:
        from inkbox_claude.gate import workstreams as ws
    except ImportError:
        ws = None
    if ws is not None and ws.ensure(store):
        ws.set_task(store, task_id, "Northwind", "rule")
        store.task_event(task_id, "inbound", "The Northwind welcome emails keep bouncing from their shared inbox.", chat_id="seed-chat-1", mode="console")
        store.task_event(task_id, "outbound", "To Priya Nair on Telegram: Their shared inbox is full; I asked their admin to clear it.", chat_id="seed-chat-1")
        launch = store.create_task("Plan the Northwind launch checklist")
        ws.set_task(store, launch["id"], "Northwind", "rule")
        store.task_event(launch["id"], "inbound", "What is left before the Northwind launch on Friday?", chat_id="seed-chat-2", mode="console")
        store.task_event(launch["id"], "done", "Plan the Northwind launch checklist -> Three things are left: the pricing page, the press note and the support rota.", chat_id="seed-chat-2")
        club = store.create_task("Draft the Harbor Club welcome note")
        ws.set_task(store, club["id"], "Harbor Club", "rule")
        store.task_event(club["id"], "inbound", "[telegram group: Harbor Club Board | from: Priya Nair | your reply goes to the whole group] Can you draft the welcome note for new members?", chat_id="seed-chat-1", mode="console")
        store.task_event(club["id"], "outbound", "To Priya Nair on Telegram: The welcome note is drafted: three short paragraphs, the dates first.", chat_id="seed-chat-1")
        # Long and noisy words, as the real ones are: a message of a dozen sentences, a run's receipt and tool names, a
        # failed run's dump, a title with a password in it (made up), and a session that still has no name.
        long_text = " ".join(f"Sentence number {i} covers part of the plan for the welcome note in plain words." for i in range(1, 15))
        store.task_event(club["id"], "outbound", f"To Priya Nair on Telegram: {long_text}", chat_id="seed-chat-1")
        store.task_event(club["id"], "outbound", "To Priya Nair on Telegram: Done via Jev agent in 12.2s (1 tool call(s), 3 Jev judgment(s), 0 prose call(s)). WRITES PERFORMED: none. Nothing was sent, created, changed or deleted.\n- acme_list_contact_requests: 3 found\nThe welcome note is ready for review.", chat_id="seed-chat-1")
        store.task_event(club["id"], "failed", "Failed: none. Nothing was sent, created, changed or deleted. - apollo_emailer_campaigns_approve: ERROR: this call needs a value (an id that was never sent) so the run stopped", chat_id="seed-chat-1")
        if os.environ.get("E2E_SEED_VARIANT") != "second":
            office = store.create_task("Set up the brain for the team, password is hunter2xyz9 and then log in")
            ws.set_task(store, office["id"], "Backoffice", "rule")
            store.task_event(office["id"], "inbound", "Set up the brain for the team.", chat_id="seed-chat-2", mode="console")
            bare = store.create_task("Untitled task")
            ws.set_task(store, bare["id"], "Backoffice", "rule")
            store.task_event(bare["id"], "inbound", "Renew the domain for the club before Friday, and tell me the cost.", chat_id="seed-chat-2", mode="console")
        if os.environ.get("E2E_SEED_VARIANT") == "second":
            # The second bot's own lines of work and sessions: nothing named like the first bot's.
            ws.rename(store, "Northwind", "Riverside")
            ws.rename(store, "Harbor Club", "Pinecrest")
            with store._lock:
                store._db.execute("UPDATE tasks SET title = 'Riverside ' || title")
                store._db.commit()

    if ws is not None and ws.ensure(store) and os.environ.get("E2E_SEED_VARIANT") != "second":
        _seed_qa3(store, ws)
    if ws is not None and ws.ensure(store):
        # The chats list only conversations he made by hand (2026-12-20): the seeded ones count as made by him.
        with store._lock:
            try:
                store._db.execute("UPDATE workstreams SET manual = 1")
                store._db.commit()
            except Exception:
                store._db.rollback()   # a backend before conversations has no such column

    # Commander seed: the owner's two made-up verified handles, and the one person
    # who holds them, so the Roles/People pages can show the locked-state UI.
    store.set_approver_handles(telegram_id="1000000001", phone="5559990000")
    commander = store.create_person(display="Taylor Reyes", note="Commander (seeded for e2e)")
    store.upsert_contact("telegram", "telegram:1000000001", person_id=commander["id"], source="seed")
    store.upsert_contact("phone", "5559990000", person_id=commander["id"], source="seed")
    store.commander_person_id()  # resolve + pin


def _png(rgb) -> bytes:
    """A small made-up picture (a flat colour with a lighter band), so a thumbnail has something to show."""
    import struct
    import zlib
    w, h = 160, 100
    rows = b"".join(b"\x00" + bytes(rgb if 30 < y < 60 else (230, 230, 240)) * w for y in range(h))

    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def _seed_qa3(store: Store, ws) -> None:
    """QA pass 3 (2026-12-11): a workstream "Lab" with a photo that is kept, a photo from a chat that may concern
    patient data, machine output inside messages, a session with runs and no messages, and waiting lines."""
    import json as _json
    base = Path(os.environ.get("E2E_FILES_DIR") or (Path(os.environ.get("TMPDIR") or "/tmp") / f"e2e-files-{os.getpid()}"))
    media = base / "media"
    media.mkdir(parents=True, exist_ok=True)
    os.environ["FILE_STORE_DIR"] = str(base / "files")
    (base / "files").mkdir(exist_ok=True)
    kept = media / "whatsapp-75c20000-aaaa-4aaa-8aaa-aaaaaaaa0004-0.png"
    locked = media / "whatsapp-0e1f2a3b-0cdb-46ce-8210-3d77d3b8fe96-0.png"
    kept.write_bytes(_png((60, 110, 200)))
    locked.write_bytes(_png((200, 90, 90)))
    (base / "files" / "index.json").write_text(_json.dumps({
        "20261210-120000-photo.png": {"original_name": "photo.png", "chat": "Harbor Club Board", "content_type": "image/png", "path": str(kept)},
        "20261210-120100-photo.png": {"original_name": "photo.png", "chat": "Acme Clinic front desk", "content_type": "image/png", "path": str(locked)},
    }))
    lab = store.create_task("Photo and data check")
    ws.set_task(store, lab["id"], "Lab", "rule")
    block = "[Attachments received - saved locally. Use the Read tool to view images/files:]\n- {} (image/png)\n"
    store.task_event(lab["id"], "inbound", "Where was this taken?\n" + block.format(kept), chat_id="seed-chat-1", mode="console")
    store.task_event(lab["id"], "inbound", "And this one\n" + block.format(locked), chat_id="seed-chat-1", mode="console")
    store.task_event(lab["id"], "outbound", "To Priya Nair on Telegram: Here is what the service returned:\n```json\n" + _json.dumps(
        {"node_id": "MDQ6VXNlcjE=", "login": "octo", "id": 1, "site_admin": False, "type": "User", "url": "https://api.example.com/users/octo"}, indent=2)
        + "\n```\nand the helper I wrote:\n```python\ndef add(a, b):\n    return a + b\n```", chat_id="seed-chat-1")
    store.task_event(lab["id"], "outbound", 'To Priya Nair on Telegram: The raw answer was:\n{"node_id": "MDQ6VXNlcjE=", "login": "octo", "site_admin": false, "followers": 3}\nso it worked.', chat_id="seed-chat-1")
    # A session with runs and no messages.
    review = store.create_task("Nightly review")
    ws.set_task(store, review["id"], "Lab", "rule")
    with store._lock:  # started in the console like every session the chats show; it has runs and no messages
        store._db.execute("INSERT INTO task_origins(task_id, mode, created_at) VALUES(?,?,?)", (review["id"], "console", 1.0))
        store._db.commit()
    for summary, state in (("Read the day's mail", "done"), ("Check the calendar for clashes", "failed"), ("Tidy memory", "done")):
        req = store.create_request(chat_id="seed-chat-2", sender="owner", sender_name="Taylor Reyes", mode="email", subject=summary,
                                   original_message=summary, summary=summary, scopes=[], prompt=summary, state="pending", task_id=review["id"])
        store.set_state(req.id, state, status={"outcome": "quiet", "quiet_reason": "Nothing needed doing."} if state == "done" else {})
    # Waiting lines: one that says what it waits on, one with nothing to say (not drawn).
    hold = store.create_task("Hold check")
    ws.set_task(store, hold["id"], "Lab", "rule")
    store.task_event(hold["id"], "inbound", "Please send the agenda to Priya.", chat_id="seed-chat-1", mode="console")
    asked = store.create_request(chat_id="seed-chat-1", sender="owner", sender_name="Taylor Reyes", mode="email", subject="agenda",
                                 original_message="send the agenda", summary="Send the agenda to Priya", scopes=["email_send"],
                                 prompt="send the agenda", state="pending", task_id=hold["id"])
    store.set_state(asked.id, "pending", status={"confirm": {"about": ["Priya Nair"], "kind": "send"}})
    blank = store.create_request(chat_id="seed-chat-1", sender="owner", sender_name="Taylor Reyes", mode="email", subject="blank",
                                 original_message="blank", summary="", scopes=[], prompt="blank", state="pending", task_id=hold["id"])
    # The Lab line is the oldest: the other checks read the three most recent.
    with store._lock:
        store._db.execute("UPDATE workstreams SET updated_at = 1000 WHERE name = 'Lab'")
        store._db.execute("UPDATE tasks SET updated_at = 1000 WHERE workstream_id IN (SELECT id FROM workstreams WHERE name = 'Lab')")
        store._db.commit()


async def run(host: str, port: int, allowed_origins: str, db_path: str) -> None:
    os.environ["CONSOLE_ALLOWED_ORIGINS"] = allowed_origins
    # Workstreams are seeded by hand below; no rules file and no model call in the e2e backend.
    os.environ.setdefault("WORKSTREAM_MODEL", "0")
    os.environ.setdefault("WORKSTREAM_RULES", "/nonexistent/workstreams.yaml")
    store = Store(db_path)
    _seed(store)
    gateway = FakeGateway(store, db_path)

    app = web.Application()
    # Fake identity image: this harness must never fetch an external identity.
    routes._avatar_cache.update(at=time.time(), body=b'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#030411"/></svg>', type="image/svg+xml")
    routes.register(app, gateway)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, host, port)
    await site.start()
    print(f"READY backend http://{host}:{port} (bound 0.0.0.0, origins={allowed_origins})", flush=True)
    while True:
        await asyncio.sleep(3600)


def main() -> None:
    host = sys.argv[1] if len(sys.argv) > 1 else "0.0.0.0"
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8781
    allowed_origins = sys.argv[3] if len(sys.argv) > 3 else ""
    db_path = sys.argv[4] if len(sys.argv) > 4 else "/tmp/e2e-console.db"
    asyncio.run(run(host, port, allowed_origins, db_path))


if __name__ == "__main__":
    main()
