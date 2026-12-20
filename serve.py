#!/usr/bin/env python3
"""Tiny static server for the Blatbot console frontend. No build step, no framework,
no dependency outside the Python standard library.

Serves:
  /static/*          -> files under ./static
  /static/brand.svg  -> an SVG wrapping the picture in ICON_DIR (the file itself when there is none)
  /favicon.ico, /favicon.png, /apple-touch-icon.png, /apple-touch-icon-precomposed.png
                      -> the image files in ICON_DIR (404, empty, when a file is missing)
  everything else     -> index.html (the client-side router in console.js decides
                          what to render from the path), so a reload or a typed-in
                          URL for /console/roles works exactly like a click did.

This process never talks to the gateway. The frontend's config.js tells the browser
where the API lives; this server just hands out bytes.

Run: python3 serve.py [port]   (default 8793)
"""

from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = 8793

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "application/javascript",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
    ".json": "application/json",
}


# Browsers ask the site root for an icon whatever the page's <link> says (Safari for the apple-touch
# ones, every browser for /favicon.ico), and Safari remembers an address that did not answer an image.
# So these four are answered from local image files, never from the page and never through the gateway:
# tools/refresh-tab-icon.py writes them into ICON_DIR (default ./icons, not in git) from the bot's picture.
# A missing file is a 404 with no body. A query (?v=2) is ignored, so a link can carry a version.
ICON_DIR = Path(os.environ.get("ICON_DIR") or ROOT / "icons")
ICON_FILES = {
    "/favicon.ico": ("favicon.ico", "image/x-icon"),
    "/favicon.png": ("favicon.png", "image/png"),
    "/apple-touch-icon.png": ("apple-touch-icon.png", "image/png"),
    "/apple-touch-icon-precomposed.png": ("apple-touch-icon.png", "image/png"),
}
ICON_CACHE = "no-cache"  # revalidate every time (a 304 when the file is unchanged), so a new picture shows at once
# The old tab-icon address /static/brand.svg: Safari still remembers it. It answers an SVG wrapping the
# current picture (apple-touch-icon.png, else favicon.png) as a data URI; no picture yet -> the file as before.
BRAND_SVG_SOURCES = ("apple-touch-icon.png", "favicon.png")

# Private, per-machine settings live outside the repository, in ~/.config/blatbot-console/ (the folder the
# tab-icon refresh also uses). /local/icon-rules.json answers the content of icon-rules.json there, a list of
# [pattern, icon] pairs the page tries before its built-in icon rules, or [] when the file is absent or is not
# a JSON list. Read only; nothing is ever written.
SETTINGS_DIR = Path(os.environ.get("CONSOLE_SETTINGS_DIR") or Path.home() / ".config" / "blatbot-console")
ICON_RULES_FILE = "icon-rules.json"


def _icon_rules() -> bytes:
    try:
        data = json.loads((SETTINGS_DIR / ICON_RULES_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = []
    return json.dumps(data if isinstance(data, list) else []).encode()


# A versioned asset (?v=...) never changes under its address, so the browser keeps it; everything else
# is revalidated (a 304 when unchanged). Text is gzipped once per file version.
IMMUTABLE = "public, max-age=31536000, immutable"
REVALIDATE = "no-cache"
_GZ: dict = {}


def _gzipped(file_path: Path, stat, data: bytes) -> bytes:
    import gzip
    key = (str(file_path), stat.st_mtime_ns, stat.st_size)
    hit = _GZ.get(key)
    if hit is None:
        hit = gzip.compress(data, 6)
        _GZ[key] = hit
    return hit


class Handler(BaseHTTPRequestHandler):
    def _resolve(self):
        path, _, query = self.path.partition("?")
        if path.startswith("/static/"):
            file_path = ROOT / path.lstrip("/")
        else:
            file_path = ROOT / "index.html"
        return file_path, query

    def _send_icon(self, name: str, ctype: str, body: bool):
        try:
            data = (ICON_DIR / name).read_bytes()
            st = (ICON_DIR / name).stat()
        except OSError:
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        self._send_validated(data, ctype, f'"{st.st_mtime_ns:x}-{st.st_size:x}"', body)

    def _send_validated(self, data: bytes, ctype: str, etag: str, body: bool):
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", ICON_CACHE)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", ICON_CACHE)
        self.send_header("ETag", etag)
        self.end_headers()
        if body:
            self.wfile.write(data)

    def _brand_svg(self, body: bool) -> bool:
        """Answer /static/brand.svg with the current picture; False -> fall back to the file."""
        import base64
        for name in BRAND_SVG_SOURCES:
            try:
                png = (ICON_DIR / name).read_bytes()
                st = (ICON_DIR / name).stat()
            except OSError:
                continue
            svg = ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
                   'viewBox="0 0 256 256" width="256" height="256">'
                   '<image width="256" height="256" preserveAspectRatio="xMidYMid slice" '
                   f'href="data:image/png;base64,{base64.b64encode(png).decode()}"/></svg>').encode()
            self._send_validated(svg, "image/svg+xml", f'"{st.st_mtime_ns:x}-{st.st_size:x}-{name}"', body)
            return True
        return False

    def _send(self, body: bool):
        icon = ICON_FILES.get(self.path.partition("?")[0])
        if icon:
            self._send_icon(*icon, body)
            return
        if self.path.partition("?")[0] == "/local/icon-rules.json":
            data = _icon_rules()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            if body:
                self.wfile.write(data)
            return
        if self.path.partition("?")[0] == "/static/brand.svg" and self._brand_svg(body):
            return
        file_path, query = self._resolve()
        if not file_path.is_file() or ROOT not in file_path.resolve().parents:
            self.send_response(404)
            self.end_headers()
            return
        stat = file_path.stat()
        etag = f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'
        versioned = file_path.name != "index.html" and any(q.startswith("v=") for q in query.split("&"))
        cache = IMMUTABLE if versioned else REVALIDATE
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache)
            self.end_headers()
            return
        data = file_path.read_bytes()
        ctype = CONTENT_TYPES.get(file_path.suffix, "application/octet-stream")
        gz = file_path.suffix in (".html", ".css", ".js", ".svg", ".json", ".txt") and "gzip" in (self.headers.get("Accept-Encoding") or "")
        if gz:
            data = _gzipped(file_path, stat, data)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("ETag", etag)
        self.send_header("Vary", "Accept-Encoding")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        if body:
            self.wfile.write(data)

    def do_GET(self):
        self._send(True)

    def do_HEAD(self):
        self._send(False)

    def log_message(self, fmt, *args):
        pass


def main():
    import os
    port = int(sys.argv[1]) if len(sys.argv) > 1 else PORT
    # BIND_HOST defaults to loopback for local dev. The systemd unit sets it to the
    # box's Tailscale address so the frontend, like the backend, is reachable only
    # over the tailnet -- never 0.0.0.0.
    host = os.getenv("BIND_HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"blatbot-console frontend listening on http://{host}:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
