"""Points the gateway's modules at its made-up fixture instance, so the end-to-end launchers
run against the same registry and identity the gateway's own tests use, not against whatever
registry happens to be on this machine. Call apply(backend_repo) after the gateway path is on
sys.path and before any inkbox_claude module is imported."""

from __future__ import annotations

import os
from pathlib import Path


def apply(backend_repo: Path) -> None:
    fixtures = Path(backend_repo) / "tests" / "fixtures"
    if not (fixtures / "instance").is_dir():
        return  # an older gateway checkout without the fixture: leave the environment as it is
    os.environ["OWNER_NAME"] = "Robin Vale"
    os.environ["ASSISTANT_EMAIL"] = "robin-bot@example.com"
    os.environ["SERVER_NAME"] = "night-owl"
    os.environ["GATE_INSTANCE_DIR"] = str(fixtures / "instance")
    if (fixtures / "vault").is_dir():
        os.environ["BLATBOT_VAULT_DIR"] = str(fixtures / "vault")
    for name in ("OWNER_FIRST_NAME", "ASSISTANT_NAME", "GATE_SCOPES_FILE", "INSTANCE_PROFILE"):
        os.environ.pop(name, None)
