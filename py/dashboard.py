import json
import os
import posixpath
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from anthropic import Anthropic
from dotenv import load_dotenv

from py.prompts import ADAPTIVE_THINKING_MODELS, SYSTEM_PROMPT, build_user_prompt

load_dotenv()

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANALYSIS_MODEL = os.getenv("ANALYSIS_MODEL", "claude-opus-4-8")
MAX_BODY_BYTES = 20 * 1024 * 1024
STREAM_SENTINEL = "\x1e"

ALLOWED_FILES = {"/", "/index.html", "/main.css"}
ALLOWED_PREFIXES = ("/vendor/", "/output/", "/js/")

anthropic_client = Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))


class DashboardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def _path_allowed(self):
        path = posixpath.normpath(unquote(urlsplit(self.path).path)) or "/"
        if path in ALLOWED_FILES:
            return True
        if any(part.startswith(".") for part in path.split("/") if part):
            return False
        return path.startswith(ALLOWED_PREFIXES)

    def do_GET(self):
        if not self._path_allowed():
            self.send_error(404, "Not found")
            return
        super().do_GET()

    def do_HEAD(self):
        if not self._path_allowed():
            self.send_error(404, "Not found")
            return
        super().do_HEAD()

    def _send_json(self, status, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _local_hosts(self):
        port = self.server.server_address[1]
        return {f"{name}:{port}" for name in ("localhost", "127.0.0.1")}

    def _request_is_local(self):
        allowed = self._local_hosts()
        if (self.headers.get("Host") or "").lower() not in allowed:
            return False
        origin = self.headers.get("Origin")
        if origin is None:
            return True
        parts = urlsplit(origin)
        return parts.scheme == "http" and parts.netloc.lower() in allowed

    def do_POST(self):
        if self.path != "/api/analyze":
            self._send_json(404, {"error": "Unknown endpoint"})
            return

        if not self._request_is_local():
            self._send_json(403, {"error": "Cross-origin requests are not allowed"})
            return

        content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip()
        if content_type.lower() != "application/json":
            self._send_json(415, {"error": "Content-Type must be application/json"})
            return

        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send_json(400, {"error": "Missing or oversized request body"})
                return
            payload = json.loads(self.rfile.read(length))
            stories = payload.get("stories") if isinstance(payload, dict) else None
            if not isinstance(stories, list) or not stories:
                self._send_json(
                    400, {"error": "stories must be a non-empty list"}
                )
                return
            if not isinstance(payload.get("runs") or [], list):
                payload["runs"] = []
        except (ValueError, json.JSONDecodeError):
            self._send_json(400, {"error": "Invalid JSON body"})
            return

        if not os.environ.get("ANTHROPIC_API_KEY"):
            self._send_json(500, {"error": "ANTHROPIC_API_KEY is not set in .env"})
            return

        request_kwargs = {
            "model": ANALYSIS_MODEL,
            "max_tokens": 8000,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": build_user_prompt(payload)}],
        }
        if ANALYSIS_MODEL.startswith(ADAPTIVE_THINKING_MODELS):
            request_kwargs["thinking"] = {"type": "adaptive"}

        try:
            stream_ctx = anthropic_client.messages.stream(**request_kwargs)
            stream = stream_ctx.__enter__()
        except Exception as exc:
            self._send_json(502, {"error": f"Claude request failed: {exc}"})
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Analysis-Model", ANALYSIS_MODEL)
        self.end_headers()
        try:
            for text in stream.text_stream:
                self.wfile.write(text.encode("utf-8"))
                self.wfile.flush()
            final = stream.get_final_message()
            trailer = STREAM_SENTINEL + json.dumps(
                {"stop_reason": final.stop_reason}
            )
            self.wfile.write(trailer.encode("utf-8"))
        except BrokenPipeError:
            pass
        except Exception as exc:
            try:
                message = f"\n\n[Analysis interrupted: {exc}]"
                self.wfile.write(message.encode("utf-8"))
            except OSError:
                pass
        finally:
            stream_ctx.__exit__(None, None, None)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("Warning: ANTHROPIC_API_KEY is not set - the dashboard will work, "
              "but the Claude analysis button will fail until you add it to .env.")
    server = ThreadingHTTPServer(("127.0.0.1", port), DashboardHandler)
    print(f"Dashboard: http://localhost:{port}/  (analysis model: {ANALYSIS_MODEL})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass