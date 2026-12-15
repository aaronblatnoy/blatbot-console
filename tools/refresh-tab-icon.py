#!/usr/bin/env python3
"""Writes the console's tab icon files from the bot's own picture.

serve.py answers /favicon.ico, /favicon.png, /apple-touch-icon.png and /apple-touch-icon-precomposed.png
from these files, so the tab icon never depends on the gateway being up at the moment a browser asks.
Run it on the server (a systemd user timer does, hourly): it fetches the picture from the gateway's
avatar endpoint, centre-crops it square, and writes favicon.ico (16, 32, 48), favicon.png (64) and
apple-touch-icon.png (180) into the icon folder, each atomically. If the fetch or the decode fails it
leaves the existing files alone and exits 1.

  AVATAR_URL   the gateway's avatar address (or the first argument); set on the server, never in git
  ICON_DIR     where the files go (or --out); default ./icons next to serve.py, which git ignores

Needs Pillow (the server's system Python has it).
"""

from __future__ import annotations

import argparse
import io
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def fetch(url: str, timeout: float = 20.0) -> bytes:
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        ctype = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if resp.status != 200 or not ctype.startswith("image/") or "svg" in ctype:
            raise RuntimeError(f"not a raster picture: {resp.status} {ctype}")
        return resp.read()


def render(source: bytes) -> dict:
    """The three files as bytes, or an exception. Nothing is written here."""
    from PIL import Image  # imported here so --help works without Pillow

    with Image.open(io.BytesIO(source)) as img:
        img.load()
        img = img.convert("RGBA")
    side = min(img.size)
    left, top = (img.width - side) // 2, (img.height - side) // 2
    square = img.crop((left, top, left + side, top + side))

    def sized(n: int):
        return square.resize((n, n), Image.LANCZOS)

    def png(n: int) -> bytes:
        out = io.BytesIO()
        sized(n).save(out, format="PNG", optimize=True)
        return out.getvalue()

    ico = io.BytesIO()
    sized(256).save(ico, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    return {"favicon.ico": ico.getvalue(), "favicon.png": png(64), "apple-touch-icon.png": png(180)}


def write_atomically(folder: Path, files: dict) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    staged = []
    try:
        for name, data in files.items():
            tmp = folder / f".{name}.{os.getpid()}.tmp"
            tmp.write_bytes(data)
            staged.append((tmp, folder / name))
        for tmp, final in staged:
            os.replace(tmp, final)
    finally:
        for tmp, _ in staged:
            tmp.unlink(missing_ok=True)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("url", nargs="?", default=os.environ.get("AVATAR_URL"), help="the gateway's avatar address (default: $AVATAR_URL)")
    ap.add_argument("--out", default=os.environ.get("ICON_DIR") or str(ROOT / "icons"), help="icon folder (default: $ICON_DIR or ./icons)")
    args = ap.parse_args(argv)
    if not args.url:
        print("no avatar address: pass it or set AVATAR_URL", file=sys.stderr)
        return 1
    try:
        files = render(fetch(args.url))
    except Exception as exc:  # noqa: BLE001  any failure leaves the existing files as they are
        print(f"tab icon not updated: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    write_atomically(Path(args.out), files)
    print("tab icon updated: " + ", ".join(f"{n} {len(d)} bytes" for n, d in files.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
