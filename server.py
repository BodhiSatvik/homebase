#!/usr/bin/python3
"""Homebase's local server: the pages, and the user's day as JSON. It answers only on 127.0.0.1, and only its own pages may write."""
import contextlib
import json
import logging
import mimetypes
import os
import signal
import socket
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

BORN = time.time()  # before any of ours is read, or a change in between would be missed

from hb import faults

if __name__ == "__main__":  # before the rest of ours is loaded, so that a mistake in that is in the log too
    faults.begin(sys.argv[sys.argv.index("--log") + 1] if "--log" in sys.argv else None)

from hb import config
from hb.app import App, HttpError

HERE = Path(__file__).resolve().parent
MAX_BODY = 256 * 1024
JSON = "application/json"
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}
AGAIN = b"""<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="1"><title>Homebase</title><p>Homebase has changed and starts again. If nothing comes, the terminal says why."""
log = logging.getLogger("homebase")


def changed():
    """Whether something the server reads only as it starts is newer than it: its code, what setup wrote down, and the user's own pages. The app looks at the same files (shell/Server.swift). A date that hasn't come yet is no change, or it would start again for ever."""
    mine, now = config.local(), time.time()
    files = [HERE / "server.py", *HERE.glob("hb/*.py"), *HERE.glob("hb/*.json"), mine / "config.json", *mine.glob("pages/*/server.py"), *mine.glob("pages/*/page.json")]
    return any(BORN < file.stat().st_mtime <= now for file in files if file.exists())


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def setup(self):
        super().setup()
        self.server.lines.add(self)

    def finish(self):
        self.server.lines.discard(self)
        super().finish()

    def handle_one_request(self):
        super().handle_one_request()
        if self.server.leaving:
            self.close_connection = True

    def do_GET(self):
        self.answer("GET", b"")

    def do_HEAD(self):
        self.answer("HEAD", b"")

    def do_POST(self):
        self.server.saving.add(self)
        try:
            self.take_post()
        finally:
            self.server.saving.discard(self)

    def take_post(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            length = -1
        # Read the body before any check, so a refusal isn't cut off by a reset connection.
        raw = self.rfile.read(min(length, MAX_BODY + 1)) if length > 0 else b""
        if length < 0 or length > MAX_BODY:
            self.close_connection = True
            return self.send_json(413, {"error": "too big"})
        self.answer("POST", raw)

    def answer(self, method, raw):
        try:
            self.route(method, raw)
        except HttpError as e:
            self.send_json(e.status, {"error": str(e)})
        except (ConnectionError, TimeoutError):
            self.close_connection = True  # the page went away
        except Exception:
            log.exception("%s %s failed", method, urlsplit(self.path).path)
            self.send_json(500, {"error": "Something broke in Homebase. The log has the details"})

    def route(self, method, raw):
        app, url = self.server.app, urlsplit(self.path)
        if self.headers.get("Host") != self.server.host:
            raise HttpError(403, "wrong host")
        if self.headers.get("Sec-Fetch-Site", "none") not in ("same-origin", "none"):  # "none" is an address that was typed or clicked
            raise HttpError(403, "only Homebase’s own pages can ask")
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        if method == "POST":
            if self.headers.get("Origin") != self.server.origin or self.headers.get_content_type() != JSON:
                raise HttpError(403, "only Homebase’s own pages can write")
            fn = app.posts.get(url.path)
            if fn is None:
                raise HttpError(404, "no such address")
            try:
                body = json.loads(raw)
            except ValueError:
                raise HttpError(400, "not JSON") from None
            if not isinstance(body, dict):
                raise HttpError(400, "not an object")
            return self.send_json(200, app.post(fn, body))
        if url.path in app.gets:
            return self.send_json(200, app.call(app.gets[url.path], query))
        if url.path.startswith("/api/"):
            raise HttpError(404, "no such address")
        if url.path == "/js/local.js":
            return self.send(200, "text/javascript; charset=utf-8", app.local.script())
        if url.path.startswith("/local/") and (own := app.local.file(url.path.removeprefix("/local/"))):
            return self.send_file(own)
        if url.path == "/" and self.server.typed and changed():
            self.server.again = True
            self.send(200, "text/html; charset=utf-8", AGAIN)
            return threading.Thread(target=self.server.shutdown).start()
        name = "index.html" if url.path == "/" else url.path.lstrip("/")
        path = (self.server.web / name).resolve()
        if not path.is_relative_to(self.server.web) or not path.is_file():
            raise HttpError(404, "no such page")
        self.send_file(path)

    def send_json(self, status, data):
        self.send(status, JSON, json.dumps(data, ensure_ascii=False).encode(errors="replace"))

    def send(self, status, kind, body):
        self.send_response(status)
        for k, v in HEADERS.items():
            self.send_header(k, v)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_file(self, path):
        kind = {".js": "text/javascript", ".mjs": "text/javascript"}.get(path.suffix) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        self.send(200, kind + ("; charset=utf-8" if kind.startswith("text/") else ""), path.read_bytes())

    def log_message(self, *args):
        pass  # failures are logged in answer(); the rest is noise


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # Python's default of 5 refuses connections when a page asks for all its files at once

    def __init__(self, *args):
        super().__init__(*args)
        self.lines = set()  # the connections that are open, most of them idle: the page keeps some for its next requests
        self.saving = set()  # the changes being written right now
        self.leaving = False
        self.typed, self.again = False, False  # typed: somebody runs their own in a terminal, so nobody but this server sees that its code is new. again: then it starts anew

    def handle_error(self, request, address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):  # the page went away in the middle of an answer
            log.exception("answering a request")


def make_server(app, port, web=HERE / "web"):
    server = Server(("127.0.0.1", port), Handler)
    server.app, server.web = app, Path(web).resolve()
    server.host = f"127.0.0.1:{server.server_port}"
    server.origin = f"http://{server.host}"
    return server


def main():
    demo, typed = "--demo" in sys.argv, "--open" in sys.argv or "--again" in sys.argv  # typed: ./homebase demo or ./homebase run, in a terminal
    app = App.demo() if demo else App.real()
    port = int(os.environ.get("HOMEBASE_PORT") or (config.DEMO if demo else config.read())["port"])
    try:
        server = make_server(app, port)
    except OSError as e:
        if typed:
            sys.exit(f"Port {port} is taken. If Homebase is already open, it’s at http://127.0.0.1:{port}/. Otherwise, put another port in {config.local() / 'config.json'}")
        log.error("can't listen: %s", e.strerror)
        sys.exit(e.errno)  # 48, "address in use", is the one the app explains
    if typed:
        app.log, server.typed = "The terminal it was started in", not demo
        print("Homebase changed, so it restarted." if "--again" in sys.argv else f"Homebase{' with made-up data' * demo} is at {server.origin}/\nPress Ctrl-C to stop it{', and nothing is kept' * demo}.", flush=True)
        if "--open" in sys.argv and not os.environ.get("HOMEBASE_HOME"):  # a test or a trial
            webbrowser.open(f"{server.origin}/")
    else:
        log.info("Homebase on %s", server.origin)
    if "--with-app" in sys.argv:
        threading.Thread(target=quit_with_app, args=(server,), daemon=True).start()
        print("ready", flush=True)
    for end in (signal.SIGTERM, signal.SIGHUP):  # `kill`, or a terminal window that closes, ends it as Ctrl-C does. Else what it started and a demo's folder would stay
        if signal.getsignal(end) != signal.SIG_IGN:  # nohup wants it to go on
            signal.signal(end, signal.default_int_handler)
    try:
        app.open()
        server.serve_forever()
    except (KeyboardInterrupt, ValueError):  # the second: the app has quit already, and the port is closed
        pass
    app.close()
    end = time.monotonic() + 150  # what was just added is still saved: a ticket or an own page can take a while over it
    time.sleep(.2)
    while server.saving and time.monotonic() < end:
        time.sleep(.05)
    if server.again:
        server.server_close()
        os.environ["HOMEBASE_PORT"] = str(server.server_port)  # the page asks for it where it was
        os.execv(sys.executable, [sys.executable, sys.argv[0], "--again"])


def quit_with_app(server):
    """The app holds the other end of our stdin. When it quits or crashes that end closes. The port is free at once, and main() sees to the rest.
    After ⌘R a new server has the port, so the page must not go on asking this one: every line is hung up, after the answer it may be waiting for."""
    while os.read(0, 4096):  # past sys.stdin, which an exit() in an own page would close
        pass
    server.leaving = True
    server.server_close()
    for line in server.lines - server.saving:
        with contextlib.suppress(OSError):  # it is gone already
            line.connection.shutdown(socket.SHUT_RD)
    server.shutdown()


if __name__ == "__main__":
    main()
