"""Made-up tools for the stub's tool table (/console/api/tools and friends), in the shapes the gateway's tool table
returns (inkbox_claude/console/tools.py and gate/toolclass.py in the backend). About 3,000 invented tools across
about 50 invented connections, generated the same way every run: reads, writes and hard writes, tools nobody has
classified, classes nobody has confirmed, tools with argument rules, and tools with their own permission.

Connection names are invented; a connection named after a real kind of product (mail, a code host, a cloud) gets
that product's logo on the page. Nothing here is real data. Standard library only.
"""

from __future__ import annotations

import random
import time
from typing import Any, Dict, List, Optional, Tuple

READ, WRITE, HARD = "read", "write", "hard_write"
CLASSES = (READ, WRITE, HARD)
ALLOW, ASK, ALWAYS, NEVER = "allow", "ask", "always_allow", "never"
CLASS_PERMISSIONS = {HARD: (ASK, ALWAYS, NEVER), WRITE: (ALLOW, ASK, NEVER), READ: (ALLOW,)}
DEFAULT_PERMISSION = {HARD: ASK, WRITE: ALLOW, READ: ALLOW}
CLASS_WORDS = {READ: "read", WRITE: "write", HARD: "hard write"}
SEEDED = "seeded"
OWNER = "console"
# A merge or a deploy never runs without a yes, whatever the setting says (the backend's NEVER_ALWAYS_KINDS).
NEVER_ALWAYS_KINDS = {"release"}

READ_VERBS = ["list", "get", "search", "read", "view", "find", "show", "fetch", "describe", "count", "export", "status"]
WRITE_VERBS = ["create", "update", "draft", "add", "rename", "edit", "label", "tag", "move", "copy", "save", "archive"]
HARD_VERBS = [("send", "reach"), ("delete", "delete"), ("publish", "reach"), ("share", "access"), ("invite", "access"),
              ("merge", "release"), ("deploy", "release"), ("pay", "spend"), ("submit", "reach"), ("restart", "run"),
              ("revoke", "access"), ("purge", "delete")]

# (connection, how many tools, the things its tools act on)
CONNECTIONS: List[Tuple[str, int, List[str]]] = [
    ("acme-google", 150, ["gmail message", "gmail thread", "gmail label", "drive file", "drive folder", "doc", "sheet",
                          "calendar event", "form", "slide deck", "contact", "task list", "comment", "filter"]),
    ("harbor-google", 150, ["gmail message", "gmail thread", "gmail label", "drive file", "drive folder", "doc", "sheet",
                            "calendar event", "form", "slide deck", "contact", "task list", "comment", "filter"]),
    ("studio-google", 140, ["gmail message", "gmail thread", "drive file", "drive folder", "doc", "sheet", "calendar event",
                            "form", "contact", "comment", "named range", "chart"]),
    ("lake-drive", 90, ["file", "folder", "permission", "shared drive", "revision", "comment", "shortcut", "upload"]),
    ("acme-calendar", 30, ["event", "calendar", "attendee", "reminder", "free busy"]),
    ("acme-github", 110, ["repository", "issue", "pull request", "branch", "commit", "release", "workflow run",
                          "review", "label", "gist", "discussion"]),
    ("harbor-slack", 60, ["message", "channel", "thread", "reaction", "user", "file", "reminder", "canvas"]),
    ("studio-notion", 45, ["page", "database", "block", "comment", "user", "view"]),
    ("acme-outlook", 70, ["mail message", "mail folder", "event", "contact", "rule", "category", "attachment"]),
    ("acme-teams", 35, ["chat", "channel message", "meeting", "team", "member"]),
    ("acme-sharepoint", 40, ["site", "list item", "document", "library", "page"]),
    ("acme-onedrive", 30, ["file", "folder", "share link", "version"]),
    ("studio-zoom", 25, ["meeting", "recording", "registrant", "webinar"]),
    ("studio-zapier", 22, ["zap", "action", "run", "connection"]),
    ("harbor-salesforce", 120, ["account", "contact", "lead", "opportunity", "case", "campaign", "report", "task",
                                "note", "quote"]),
    ("harbor-hubspot", 110, ["contact", "company", "deal", "ticket", "email campaign", "list", "workflow", "note",
                             "meeting", "property"]),
    ("studio-linkedin", 16, ["post", "profile", "message", "connection"]),
    ("garden-instagram", 14, ["post", "story", "insight", "comment"]),
    ("acme-dropbox", 45, ["file", "folder", "shared link", "file request", "paper doc"]),
    ("harbor-box", 40, ["file", "folder", "collaboration", "metadata", "sign request"]),
    ("acme-aws", 150, ["bucket", "object", "instance", "function", "log group", "stack", "queue", "topic", "table",
                       "role", "policy", "alarm", "secret"]),
    ("studio-cloudflare", 90, ["zone", "dns record", "worker", "page project", "kv namespace", "r2 bucket", "firewall rule",
                               "tunnel"]),
    ("studio-vercel", 40, ["project", "deployment", "domain", "env var", "log"]),
    ("acme-stripe", 80, ["customer", "invoice", "payment", "refund", "subscription", "price", "product", "payout"]),
    ("acme-quickbooks", 60, ["invoice", "bill", "customer", "vendor", "report", "journal entry", "payment"]),
    ("studio-linear", 45, ["issue", "project", "cycle", "comment", "label", "team"]),
    ("harbor-jira", 60, ["issue", "sprint", "board", "comment", "worklog", "epic", "version"]),
    ("garden-trello", 30, ["board", "card", "list", "checklist", "member"]),
    ("studio-asana", 40, ["task", "project", "section", "comment", "tag", "portfolio"]),
    ("acme-airtable", 25, ["base", "table", "record", "view", "field"]),
    ("garden-telegram", 20, ["message", "chat", "photo", "contact"]),
    ("acme-twilio", 35, ["sms", "call", "number", "recording", "conversation"]),
    ("acme-auth0", 30, ["user", "role", "application", "connection", "log"]),
    ("studio-supabase", 40, ["project", "table", "migration", "function", "branch", "log"]),
    ("studio-sentry", 30, ["issue", "event", "project", "release", "alert"]),
    ("acme-docker", 25, ["container", "image", "volume", "network"]),
    ("studio-figma", 20, ["file", "comment", "component", "frame"]),
    ("garden-shopify", 60, ["product", "order", "customer", "collection", "discount", "inventory", "fulfillment"]),
    ("garden-mailchimp", 35, ["campaign", "audience", "member", "template", "report"]),
    ("acme-granola", 12, ["meeting note", "transcript", "folder"]),
    ("acme-imessage", 8, ["message", "chat"]),
    ("garden-whatsapp", 10, ["message", "chat", "template"]),
    ("garden-discord", 25, ["message", "channel", "role", "member", "thread"]),
    ("acme-analytics", 25, ["property", "report", "data stream", "custom dimension", "key event"]),
    ("studio-huggingface", 15, ["model", "dataset", "space", "inference"]),
    ("garden-club-admin", 30, ["member", "event", "newsletter signup", "board member", "semester"]),
    ("harbor-records", 24, ["record", "filing", "report", "contact"]),
    ("field-notes", 14, ["note", "notebook", "tag"]),
]

# The assistant's own tools (server "host": the console shows them with the assistant's own mark) and its own
# mail and phone (server "inkbox"); and Claude Code's built-in tools (no server).
OWN = [
    ("send_message", HARD, "reach"), ("telegram_send", HARD, "reach"), ("imessage_send", HARD, "reach"),
    ("merge_pr", HARD, "release"), ("open_pr", HARD, "release"), ("change_code", HARD, "release"),
    ("start_agent", HARD, "release"), ("start_work", HARD, "release"), ("request_access", HARD, "access"),
    ("post_stored_file", HARD, "reach"), ("state_why", READ, ""), ("remember", WRITE, ""), ("forget", WRITE, ""),
    ("note_progress", WRITE, ""), ("set_goal", WRITE, ""), ("list_goals", READ, ""), ("read_ledger", READ, ""),
    ("search_brain", READ, ""), ("read_episode", READ, ""), ("save_text", WRITE, ""), ("schedule_task", WRITE, ""),
    ("cancel_task", WRITE, ""), ("list_tasks", READ, ""), ("draft_reply", WRITE, ""), ("read_page", READ, ""),
    ("make_page", WRITE, ""), ("delete_page", HARD, "delete"), ("screenshot_page", READ, ""), ("mac_click", HARD, "run"),
    ("mac_type", HARD, "run"), ("mac_open_app", HARD, "run"), ("list_connections", READ, ""), ("add_connection", HARD, "account"),
    ("remove_connection", HARD, "account"), ("restart_self", HARD, "run"), ("tool_class", READ, ""),
    ("set_tool_class", WRITE, ""), ("propose_suggestion", WRITE, ""),
]
INKBOX = [("send_email", HARD, "reach"), ("send_sms", HARD, "reach"), ("read_mailbox", READ, ""),
          ("read_texts", READ, ""), ("list_threads", READ, ""), ("draft_email", WRITE, ""), ("place_call", HARD, "reach"),
          ("read_voicemail", READ, ""), ("mark_read", WRITE, ""), ("archive_thread", WRITE, "")]
BUILTINS = [("Read", READ), ("Grep", READ), ("Glob", READ), ("LS", READ), ("WebSearch", READ), ("WebFetch", READ),
            ("TodoWrite", WRITE), ("ToolSearch", READ), ("Edit", WRITE), ("Write", WRITE), ("Bash", HARD)]

HARD_KIND_WORDS = {
    "reach": "reaches another person", "release": "merges to a default branch or deploys to production",
    "access": "changes someone's access", "delete": "deletes or overwrites what cannot be restored",
    "spend": "spends money or starts paid compute", "account": "changes account or security settings",
    "run": "runs, starts or changes something in a live system",
}


def readable(tool: str) -> str:
    """A tool's own name in words, as the gateway sends it: "add_comment_to_pending_review" -> "Add comment to pending
    review"."""
    short = tool.split("__", 2)[-1] if tool.startswith("mcp__") and tool.count("__") >= 2 else tool
    words = short.replace("_", " ").replace("-", " ").strip()
    return words[:1].upper() + words[1:]


def connection_name(server: str) -> str:
    """A connection's name in words, as the gateway sends it ("" for the built-in tools)."""
    return {"": "", "host": "The assistant", "inkbox": "The assistant's mail and phone"}.get(
        server, server.replace("-", " ").title())


def change_row(at: float, by: str, what: str, target: str, before: Any, after: Any, rule: str = "") -> Dict[str, Any]:
    """One change, in the shape the gateway records it: the tool's own name as target, and the tool, its server, its
    connection and the rule it was about; a change to a whole class's permission names the class and no tool."""
    if what == "permission":
        return {"at": at, "by": by, "what": what, "target": CLASS_WORDS[target].capitalize(), "before": before,
                "after": after, "tool": "", "server": "", "connection": "", "rule": ""}
    server = ToolTable.server_of(target)
    return {"at": at, "by": by, "what": what, "target": readable(target), "before": before, "after": after,
            "tool": target, "server": server, "connection": connection_name(server), "rule": rule}


def _product(server: str) -> str:
    return server.split("-", 1)[-1].replace("-", " ") if "-" in server else server


def _purpose(verb: str, noun: str, server: str) -> str:
    where = _product(server).title()
    return {
        "list": f"Lists every {noun} in {where}.", "get": f"Gets one {noun} from {where}.",
        "search": f"Searches {noun}s in {where} by words.", "read": f"Reads a {noun} in {where} in full.",
        "send": f"Sends a {noun} from {where} to the people named.", "delete": f"Deletes a {noun} in {where}.",
        "create": f"Creates a new {noun} in {where}.", "update": f"Changes a {noun} in {where}.",
        "draft": f"Saves a draft {noun} in {where} without sending it.",
        "share": f"Shares a {noun} in {where} with someone.", "merge": f"Merges a {noun} in {where}.",
        "deploy": f"Deploys a {noun} in {where}.", "pay": f"Pays a {noun} through {where}.",
    }.get(verb, f"{verb.capitalize()}s a {noun} in {where}.")


def build(seed: int = 7) -> Dict[str, Any]:
    """The table: {tool: row} rows as the backend stores them (None for an unclassified tool), the overrides, the
    class settings and the change log."""
    rng = random.Random(seed)
    now = time.time()
    rows: Dict[str, Optional[Dict[str, Any]]] = {}
    purposes: Dict[str, str] = {}
    overrides: Dict[Tuple[str, str], Dict[str, Any]] = {}

    def put(tool: str, server: str, cls: Optional[str], kind: str = "", *, sure: bool = True, rules=None, by: str = SEEDED):
        if cls is None:
            rows[tool] = None
            return
        rows[tool] = {"tool": tool, "server": server, "cls": cls, "kind": kind, "rules": list(rules or []),
                      "sure": sure, "set_by": by, "set_at": now - rng.uniform(3600, 40 * 86400)}

    for server, count, nouns in CONNECTIONS:
        count = round(count * 1.2)
        combos: List[Tuple[str, str, str, str]] = []
        for noun in nouns:
            key = noun.replace(" ", "_")
            for v in READ_VERBS:
                combos.append((READ, f"{v}_{key}", v, ""))
            for v in WRITE_VERBS:
                combos.append((WRITE, f"{v}_{key}", v, ""))
            for v, kind in HARD_VERBS:
                combos.append((HARD, f"{v}_{key}", v, kind))
        rng.shuffle(combos)
        # about 47% reads, 32% writes, 21% hard writes on a plain call
        want = {READ: round(count * .47), WRITE: round(count * .32)}
        want[HARD] = count - want[READ] - want[WRITE]
        picked = []
        for c in combos:
            if want[c[0]] > 0:
                picked.append(c)
                want[c[0]] -= 1
        for cls, name, verb, kind in picked:
            tool = f"mcp__{server}__{name}"
            noun = name.split("_", 1)[1].replace("_", " ")
            purposes[tool] = _purpose(verb, noun, server)
            roll = rng.random()
            if roll < .014:
                put(tool, server, None)                       # nobody has classified it
                continue
            put(tool, server, cls, kind, sure=rng.random() > .34, by=SEEDED if rng.random() > .08 else OWNER)
        # one tool on most connections both reads and deletes, depending on an argument
        if count >= 25:
            noun = nouns[0].replace(" ", "_")
            tool = f"mcp__{server}__manage_{noun}"
            purposes[tool] = f"Gets, changes or deletes a {nouns[0]} in {_product(server).title()}, by its action."
            put(tool, server, READ, sure=rng.random() > .5, rules=[
                {"id": "r1", "when": {"arg": "action", "in": ["delete"]}, "class": HARD, "kind": "delete",
                 "why": f"deleting a {nouns[0]} cannot be undone"},
                {"id": "r2", "when": {"arg": "action", "in": ["create", "update"]}, "class": WRITE, "kind": "",
                 "why": f"creating or changing a {nouns[0]}"},
            ])

    for name, cls, kind in OWN:
        tool = f"mcp__host__{name}"
        purposes[tool] = {"send_message": "Sends a message to a person on their channel.",
                          "merge_pr": "Merges a pull request into its default branch."}.get(
            name, f"The assistant's own {name.replace('_', ' ')}.")
        put(tool, "host", cls, kind, sure=True)
    for name, cls, kind in INKBOX:
        tool = f"mcp__inkbox__{name}"
        purposes[tool] = f"The assistant's own mail and phone: {name.replace('_', ' ')}."
        put(tool, "inkbox", cls, kind, sure=True)
    for name, cls in BUILTINS:
        purposes[name] = {"Read": "reads a file", "Grep": "searches files", "Glob": "lists files", "LS": "lists a folder",
                          "WebSearch": "searches the web", "WebFetch": "reads a web page",
                          "TodoWrite": "keeps the run's own plan list; nothing outside the run",
                          "ToolSearch": "loads a tool's description", "Edit": "changes a file",
                          "Write": "writes a file", "Bash": "runs a shell command"}[name].capitalize() + "."
        put(name, "", cls, "run" if cls == HARD else "", sure=name != "Bash")

    # his own permissions on a few tools and on one argument rule
    classified = [t for t, r in rows.items() if r is not None]
    hard = [t for t in classified if rows[t]["cls"] == HARD and rows[t]["kind"] not in NEVER_ALWAYS_KINDS]
    writes = [t for t in classified if rows[t]["cls"] == WRITE]
    for tool in rng.sample(hard, 9):
        overrides[(tool, "")] = {"permission": rng.choice([ALWAYS, ALWAYS, NEVER]), "set_by": OWNER,
                                 "set_at": now - rng.uniform(3600, 9 * 86400)}
    for tool in rng.sample(writes, 6):
        overrides[(tool, "")] = {"permission": rng.choice([ASK, NEVER]), "set_by": OWNER,
                                 "set_at": now - rng.uniform(3600, 9 * 86400)}
    ruled = [t for t in classified if rows[t]["rules"]]
    for tool in ruled[:3]:
        overrides[(tool, "r1")] = {"permission": NEVER, "set_by": OWNER, "set_at": now - rng.uniform(3600, 9 * 86400)}

    settings = {HARD: ASK, WRITE: ALLOW}
    changes: List[Dict[str, Any]] = []
    for tool in rng.sample(classified, 24):
        r = rows[tool]
        changes.append(change_row(r["set_at"], OWNER, "class", tool,
                                  {"class": rng.choice(CLASSES), "kind": "", "send": False, "rules": []},
                                  {"class": r["cls"], "kind": r["kind"], "send": False, "rules": r["rules"]}))
    for (tool, rule), o in overrides.items():
        changes.append(change_row(o["set_at"], OWNER, "override", tool, None, o["permission"], rule))
    changes.append(change_row(now - 6 * 86400, OWNER, "permission", WRITE, ASK, ALLOW))
    changes.sort(key=lambda c: c["at"])
    return {"rows": rows, "purposes": purposes, "overrides": overrides, "settings": settings, "changes": changes}


class ToolTable:
    """The stub's live tool table: answers the console's reads and takes its changes, like the backend does."""

    def __init__(self) -> None:
        data = build()
        self.rows: Dict[str, Optional[Dict[str, Any]]] = data["rows"]
        self.purposes: Dict[str, str] = data["purposes"]
        self.overrides: Dict[Tuple[str, str], Dict[str, Any]] = data["overrides"]
        self.settings: Dict[str, str] = data["settings"]
        self.log: List[Dict[str, Any]] = data["changes"]

    # ---- reads -------------------------------------------------------------------------------------------------
    @staticmethod
    def server_of(tool: str) -> str:
        parts = tool.split("__")
        return parts[1] if len(parts) >= 3 and parts[0] == "mcp" else ""

    @staticmethod
    def short_of(tool: str) -> str:
        return tool.split("__", 2)[-1] if tool.startswith("mcp__") and tool.count("__") >= 2 else tool

    def class_permission(self, cls: str) -> str:
        return ALLOW if cls == READ else self.settings[cls]

    def _never_always(self, tool: str, kind: str) -> bool:
        return kind in NEVER_ALWAYS_KINDS

    def _permission(self, tool: str, cls: str, kind: str) -> Tuple[str, str, str]:
        if cls == READ:
            return ALLOW, "fixed", "a read is always allowed"
        o = self.overrides.get((tool, ""))
        if o and o["permission"] in CLASS_PERMISSIONS[cls]:
            value = o["permission"]
            if value == ALWAYS and self._never_always(tool, kind):
                value = ASK
            return value, "override", "set for this tool"
        value = self.class_permission(cls)
        if value == ALWAYS and self._never_always(tool, kind):
            value = ASK
        return value, "class", f"the setting for every {CLASS_WORDS[cls]}"

    def row(self, tool: str) -> Dict[str, Any]:
        r = self.rows.get(tool)
        server = (r or {}).get("server") if r else self.server_of(tool)
        cls = r["cls"] if r else HARD
        kind = (r["kind"] or {READ: "table", WRITE: "write", HARD: "hard"}[cls]) if r else "unclassified"
        perm, source, why = self._permission(tool, cls, kind)
        rules = [{**rule, "override": (self.overrides.get((tool, rule["id"])) or {}).get("permission")}
                 for rule in (r or {}).get("rules") or []]
        server_words = {"host": "the assistant", "inkbox": "the assistant's own mail and phone"}.get(
            server, server.replace("-", " ").title())
        short = self.short_of(tool).replace("_", " ").replace("-", " ")
        return {"tool": tool, "server": server or "", "name": readable(tool), "connection": connection_name(server or ""),
                "label": f"{server_words}: {short}" if server else short,
                "purpose": self.purposes.get(tool, ""), "class": cls, "kind": kind, "rules": rules,
                "unclassified": r is None, "sure": bool(r["sure"]) if r else False,
                "set_by": (r or {}).get("set_by") or "", "set_at": float((r or {}).get("set_at") or 0),
                "permission": perm, "permission_source": source, "permission_why": why,
                "override": (self.overrides.get((tool, "")) or {}).get("permission")}

    def classes(self) -> Dict[str, Dict[str, Any]]:
        return {c: {"permission": self.class_permission(c), "choices": list(CLASS_PERMISSIONS[c]),
                    "default": DEFAULT_PERMISSION[c]} for c in CLASSES}

    def table(self, tool: str = "", cls: str = "", unclassified_only: bool = False) -> Dict[str, Any]:
        rows = [self.row(t) for t in sorted(self.rows)]
        if tool:
            rows = [r for r in rows if r["tool"] == tool]
        if unclassified_only:
            rows = [r for r in rows if r["unclassified"]]
        if cls:
            rows = [r for r in rows if r["class"] == cls and not r["unclassified"]]
        return {"tools": rows, "classes": self.classes(), "unclassified": sum(1 for r in rows if r["unclassified"])}

    def changes(self, limit: int = 200) -> Dict[str, Any]:
        return {"changes": list(reversed(self.log))[:max(1, min(int(limit or 200), 1000))]}

    def always_rules(self) -> List[Dict[str, Any]]:
        out = []
        for (tool, rule), o in self.overrides.items():
            if o["permission"] not in (ALLOW, ALWAYS):
                continue
            server = self.server_of(tool) or "built in"
            short = self.short_of(tool).replace("_", " ").replace("-", " ")
            what = "changes" if o["permission"] == ALLOW else "hard writes"
            out.append({"id": "tool:" + tool + (f"#{rule}" if rule else ""), "tool": tool, "rule": rule, "what": "step",
                        "kind": "write" if o["permission"] == ALLOW else "hard", "at": o["set_at"], "by": o["set_by"],
                        "label": f"{server.replace('-', ' ').title()} {short}: {what}"})
        return out

    # ---- changes -----------------------------------------------------------------------------------------------
    def _record(self, what: str, target: str, before: Any, after: Any) -> Dict[str, Any]:
        tool, _, rule = target.partition("#")
        row = change_row(time.time(), OWNER, what, tool, before, after, rule)
        self.log.append(row)
        return row

    @staticmethod
    def _public(r: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return None if r is None else {"class": r["cls"], "kind": r["kind"], "send": False, "rules": list(r["rules"])}

    def set_class(self, body: Dict[str, Any]) -> Dict[str, Any]:
        tool = str(body.get("tool") or "").strip()
        if not tool:
            raise ValueError("tool is required")
        if tool not in self.rows:
            raise ValueError("no such tool")
        cls, rules = body.get("class"), body.get("rules")
        if cls is None and rules is None:
            raise ValueError("give class, rules, or both")
        if rules is not None and not isinstance(rules, list):
            raise ValueError("rules must be a list")
        old = self.rows.get(tool)
        new_cls = cls if cls is not None else (old or {}).get("cls")
        if new_cls not in CLASSES:
            raise ValueError("class must be read, write or hard_write")
        kind = body.get("kind")
        new_kind = kind if kind is not None else ((old or {}).get("kind") or "") if old and old["cls"] == new_cls else ""
        new = {"tool": tool, "server": (old or {}).get("server") or self.server_of(tool), "cls": new_cls, "kind": new_kind,
               "rules": list(rules) if rules is not None else list((old or {}).get("rules") or []), "sure": True,
               "set_by": OWNER, "set_at": time.time()}
        before = self._public(old)
        self.rows[tool] = new
        return {"tool": self.row(tool), "change": self._record("class", tool, before, self._public(new))}

    def remove_class(self, body: Dict[str, Any]) -> Dict[str, Any]:
        tool = str(body.get("tool") or "").strip()
        if not tool:
            raise ValueError("tool is required")
        before = self._public(self.rows.get(tool))
        self.rows[tool] = None
        return {"tool": self.row(tool), "change": self._record("class", tool, before, None)}

    def set_permission(self, body: Dict[str, Any]) -> Dict[str, Any]:
        cls, value = str(body.get("class") or ""), str(body.get("permission") or "")
        if cls not in (HARD, WRITE):
            raise ValueError("only a write or a hard write has a permission to set; a read is always allowed")
        if value not in CLASS_PERMISSIONS[cls]:
            raise ValueError(f"a {CLASS_WORDS[cls]} may be: {', '.join(CLASS_PERMISSIONS[cls])}")
        before = self.settings[cls]
        self.settings[cls] = value
        return {"classes": self.classes(), "change": self._record("permission", cls, before, value)}

    def set_override(self, body: Dict[str, Any]) -> Dict[str, Any]:
        tool = str(body.get("tool") or "").strip()
        if not tool:
            raise ValueError("tool is required")
        if "permission" not in body:
            raise ValueError("permission is required (null clears the override)")
        value = body.get("permission") or None
        rule = str(body.get("rule") or "")
        r = self.rows.get(tool)
        classes = ({r["cls"]} | {x["class"] for x in r["rules"]}) if r else {HARD}
        if rule:
            match = next((x for x in (r or {}).get("rules") or [] if x["id"] == rule), None)
            if match is None:
                raise ValueError(f"{self.short_of(tool)} has no argument rule {rule}")
            classes = {match["class"]}
        key = (tool, rule)
        target = tool + (f"#{rule}" if rule else "")
        before = (self.overrides.get(key) or {}).get("permission")
        if value is None:
            self.overrides.pop(key, None)
            return {"tool": self.row(tool), "change": self._record("override", target, before, None)}
        classes.discard(READ)
        if not classes:
            raise ValueError("a read is always allowed; it takes no override")
        if not any(value in CLASS_PERMISSIONS[c] for c in classes):
            c = sorted(classes)[0]
            raise ValueError(f"a {CLASS_WORDS[c]} may be: {', '.join(CLASS_PERMISSIONS[c])}")
        kind = (r or {}).get("kind") or ""
        if value == ALWAYS and kind in NEVER_ALWAYS_KINDS:
            raise ValueError("a merge, a deploy, a pull request or an agent is never always allowed")
        self.overrides[key] = {"permission": value, "set_by": OWNER, "set_at": time.time()}
        return {"tool": self.row(tool), "change": self._record("override", target, before, value)}


if __name__ == "__main__":
    t = ToolTable()
    rows = t.table()["tools"]
    from collections import Counter
    print(len(rows), "tools on", len({r["server"] for r in rows}), "connections")
    print(Counter(r["class"] for r in rows if not r["unclassified"]), "unclassified", sum(r["unclassified"] for r in rows),
          "unconfirmed", sum(1 for r in rows if not r["sure"] and not r["unclassified"]),
          "rules", sum(1 for r in rows if r["rules"]), "overrides", len(t.overrides))
