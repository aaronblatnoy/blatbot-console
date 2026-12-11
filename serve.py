#!/usr/bin/env python3
"""Tiny static server for the Blatbot console frontend. No build step, no framework,
no dependency outside the Python standard library.

Serves:
  /static/*          -> files under ./static
  everything else     -> index.html (the client-side router in console.js decides
                          what to render from the path), so a reload or a typed-in
                          URL for /console/roles works exactly like a click did.

This process never talks to the gateway. The frontend's config.js tells the browser
where the API lives; this server just hands out bytes.

Run: python3 serve.py [port]   (default 8793)
"""

from __future__ import annotations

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
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
    ".json": "application/json",
}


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

    def _send(self, body: bool):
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
