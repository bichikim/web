"""Serve isolated local benchmark pages for finer browser clock precision."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    handler = partial(Handler, directory=Path(__file__).resolve().parent / 'dist')
    ThreadingHTTPServer(('127.0.0.1', 3412), handler).serve_forever()
