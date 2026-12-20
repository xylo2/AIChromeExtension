# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Serveur HTTP E2E combinant un vrai StatusServer et les stubs Git/Export."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
import urllib.request

WATCHER_ROOT: Path = Path(__file__).resolve().parents[3] / "watch_clipboard"
if str(WATCHER_ROOT) not in sys.path:
    sys.path.insert(0, str(WATCHER_ROOT))

from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG  # noqa: E402
from clipboard_watcher.assembler import FileAssembler  # noqa: E402
from clipboard_watcher.config import WatcherConfig  # noqa: E402
from clipboard_watcher.status_server import StatusServer  # noqa: E402

PROMPTS_DIR: Path = Path(__file__).resolve().parents[2] / "prompts"

PAGE_HTML: str = """<!doctype html><html><body>
  <main>
    <div class="ds-markdown">
      <div class="code-card">
        <div class="md-code-block">
          <div><span>python</span><button type="button">Copier</button></div>
          <pre>=== FILE_PART: tools/e2e_part.py | 1/2 ===
def part_one():</pre>
        </div>
        <p>    return 1</p>
        <p>=== END_FILE ===</p>
      </div>
      <div class="code-card"><div class="md-code-block">
        <div><span>python</span><button type="button">Copier</button></div>
        <pre>=== FILE: tools/e2e_browser_ok.py ===
VALUE = 42
=== END_FILE ===</pre>
      </div></div>
    </div>
    <div class="ds-markdown">
      <div class="code-card"><div class="md-code-block">
        <pre>=== COMMIT_MESSAGE ===
feat(e2e): validation navigateur Chromium
=== END_FILE ===</pre>
      </div></div>
      <p>Peux-tu me fournir <code>tools/README.md</code> ? Réponds Continue pour recevoir la suite.</p>
    </div>
  </main>
  <form class="composer-box">
    <input type="file" />
    <textarea id="chat-input"></textarea>
    <button type="submit">Envoyer</button>
  </form>
</body></html>"""
def _load_real_templates() -> List[Dict[str, Any]]:
    """Charge tous les fichiers réels de ChromeAI/prompts/ (y compris auto/)."""
    items: List[Dict[str, Any]] = []
    if not PROMPTS_DIR.is_dir():
        return items
    for md_path in sorted(PROMPTS_DIR.rglob("*.md")):
        lines = md_path.read_text(encoding="utf-8").splitlines()
        label = lines[0].lstrip("#").strip() if lines else md_path.stem
        body = "\n".join(lines[1:]).strip()
        is_auto = md_path.parent.name == "auto" or not md_path.stem[:2].isdigit()
        items.append({
            "id": md_path.stem,
            "kind": "auto" if is_auto else "manual",
            "label": label,
            "filename": md_path.name,
            "content": body,
        })
    return items

def make_initial_state() -> Dict[str, Any]:
    """Démarre un vrai StatusServer + FileAssembler sur un workspace temporaire."""
    ws_dir = tempfile.mkdtemp(prefix="gmc_e2e_real_")
    (Path(ws_dir) / "tools").mkdir(parents=True, exist_ok=True)
    (Path(ws_dir) / "AnonVault").mkdir(parents=True, exist_ok=True)
    cfg = WatcherConfig(str(WATCHER_ROOT / "config_watch_clipboard.ini"))
    assembler = FileAssembler(ws_dir, cfg)
    GLOBAL_ACTIVITY_LOG.clear()
    real_srv = StatusServer(
        host="127.0.0.1", port=0, target_dir=ws_dir,
        assembler=assembler, api_token="",
    )
    real_srv.start()
    httpd = getattr(real_srv, "_httpd", None)
    real_port = int(httpd.server_address[1]) if httpd else int(real_srv.port)
    return {
        "workspace_dir": ws_dir, "assembler": assembler,
        "real_server": real_srv, "real_port": real_port,
        "watcher_stopped": False, "status_delay_sec": 0.0,
        "test_run_mode": "ok", "workspace_projects": ["AnonVault", "tools"],
        "clipboard_payloads": [], "resolved_requests": [],
        "locked_files": [], "git_diffs": [], "git_commit_contexts": [],
        "git_commits": [], "git_commit_payloads": [], "git_pushes": [],
        "saved_todos": [], "exported_modes": [],
        "has_syntax_error": False, "last_event": None, "recent_events": [],
    }
def _send_cors_json(
    handler: BaseHTTPRequestHandler, payload: Dict[str, Any], code: int = 200
) -> None:
    """Envoie une réponse JSON UTF-8 non mise en cache avec en-têtes CORS."""
    data = json.dumps(payload).encode("utf-8")
    handler.close_connection = True
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Connection", "close")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    handler.wfile.write(data)

def _proxy_to_real_server(
    handler: BaseHTTPRequestHandler, state: Dict[str, Any], method: str, raw_body: bytes = b""
) -> Dict[str, Any]:
    """Relaye une requête HTTP vers le vrai StatusServer Python."""
    url = f"http://127.0.0.1:{state['real_port']}{handler.path}"
    req = urllib.request.Request(
        url, data=raw_body if method == "POST" else None,
        headers={"Content-Type": "application/json"}, method=method,
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=8.0) as resp:
        return json.loads(resp.read().decode("utf-8"))

def _build_test_stream_payload(state: Dict[str, Any]) -> Dict[str, Any]:
    """Construit la réponse /test-stream simulée selon test_run_mode."""
    is_ko = state.get("test_run_mode") == "ko"
    if is_ko:
        out = "ÉCHEC (1/1 tests KO)\nFAIL: test_demo_ko (tests.test_demo.TestDemo.test_demo_ko)\n"
        return {
            "ok": True, "running": False, "passed": False,
            "offset": len(out), "chunk": out, "output": out, "uncovered": "",
        }
    out = "SUCCÈS (1/1 tests OK)\nCouverture : 100.0%\n"
    return {
        "ok": True, "running": False, "passed": True,
        "offset": len(out), "chunk": out, "output": out,
        "uncovered": "Couverture totale : 100.0%",
    }
def _handle_stub_get(handler: BaseHTTPRequestHandler, path: str) -> bool:
    """Traite les routes GET statiques de stub (TODO, Export, Git, Erreur)."""
    if path.startswith("/prompt-templates"):
        _send_cors_json(handler, {"ok": True, "templates": _load_real_templates()})
        return True
    if path.startswith("/todo-file"):
        _send_cors_json(handler, {"ok": True, "filename": "TODO.md", "content": "- [ ] Tâche initiale\n", "files": [{"path": "TODO.md", "label": "TODO.md"}]})
        return True
    if path.startswith("/export-folders"):
        _send_cors_json(handler, {"ok": True, "folders": ["ChromeAI", "watch_clipboard"], "extras": []})
        return True
    if path.startswith("/export-preview"):
        _send_cors_json(handler, {"ok": True, "modes": {"skeleton": {"files": 10, "tokens": 2000}, "code": {"files": 10, "tokens": 8000}, "tests": {"files": 5, "tokens": 4000}, "full": {"files": 15, "tokens": 12000}}})
        return True
    if path.startswith("/git-status"):
        _send_cors_json(handler, {"ok": True, "entries": [{"status": "M", "path": "ChromeAI/popup.js"}]})
        return True
    if path.startswith("/last-syntax-error"):
        _send_cors_json(handler, {"ok": True, "syntax_error": {"file": "tools/bad.py", "line": 2, "message": "SyntaxError", "snippet": "> 2: def x(:"}})
        return True
    return False

def _handle_wakeup_or_status(handler: BaseHTTPRequestHandler, state: Dict[str, Any]) -> bool:
    """Traite GET /wakeup et GET /status pour le serveur E2E."""
    p = handler.path
    if p.startswith("/wakeup"):
        if state.get("watcher_stopped"):
            _send_cors_json(handler, {"ok": False, "status": "stopped"}, code=503)
            return True
        _send_cors_json(handler, {"ok": True, "status": "ok", "service": "watch_clipboard", "port": int(state.get("mock_port", 18765))})
        return True
    if p.startswith("/status"):
        delay = float(state.get("status_delay_sec") or 0.0)
        if delay > 0:
            time.sleep(delay)
        if state.get("watcher_stopped"):
            _send_cors_json(handler, {"ok": False, "status": "stopped"}, code=503)
            return True
        data = _proxy_to_real_server(handler, state, "GET")
        data.update({"has_git": True, "has_run_tests_clip": True, "has_todo": True, "has_exporter": True})
        if state["has_syntax_error"]:
            data["has_syntax_error"] = True
            data["last_event"] = state["last_event"]
            data["recent_events"] = state["recent_events"]
        _send_cors_json(handler, data)
        return True
    return False
def _handle_get(handler: BaseHTTPRequestHandler, state: Dict[str, Any]) -> None:
    """Traite les routes GET via le vrai StatusServer et les stubs restants."""
    p = handler.path
    if _handle_wakeup_or_status(handler, state):
        return
    if p.startswith("/workspace-projects"):
        _send_cors_json(handler, {"ok": True, "root_dir": state["workspace_dir"], "projects": state["workspace_projects"]})
        return
    if p.startswith("/activity-log") or p.startswith("/read-file"):
        _send_cors_json(handler, _proxy_to_real_server(handler, state, "GET"))
        return
    if p.startswith("/test-runner-args"):
        args = [
            {"name": "no_clipboard", "flag": "--no-clipboard", "kind": "bool", "default": True, "help": "Sans presse-papiers"},
            {"name": "failed_tests", "flag": "--failed-tests", "kind": "value", "default": "", "help": "Tests KO"},
        ]
        _send_cors_json(handler, {"ok": True, "script": "run_tests_clip.py", "args": args})
        return
    if p.startswith("/test-stream"):
        _send_cors_json(handler, _build_test_stream_payload(state))
        return
    if _handle_stub_get(handler, p):
        return
    handler.send_response(200)
    handler.send_header("Content-Type", "text/html; charset=utf-8")
    handler.end_headers()
    handler.wfile.write(PAGE_HTML.encode("utf-8"))

def _handle_git_post(path: str, body: Dict[str, Any], state: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Traite les routes POST Git simulées (/git-diff, /git-commit-context, /git-commit, /git-push)."""
    if path.startswith("/git-commit-context"):
        state["git_commit_contexts"].append(dict(body))
        return {"ok": True, "filename": "git_commit_context.txt", "content": "=== GIT DIFF ===\n+ok\n=== DOCS ===\n"}
    if path.startswith("/git-diff"):
        state["git_diffs"].append(list(body.get("files") or []))
        return {"ok": True, "filename": "git_changes.diff.txt", "content": "diff --git a/x b/x\n+ok\n"}
    if path.startswith("/git-commit"):
        state["git_commits"].append(str(body.get("message", "")))
        state.setdefault("git_commit_payloads", []).append(dict(body))
        return {"ok": True, "output": "[main 1234567] commit ok"}
    if path.startswith("/git-push"):
        state["git_pushes"].append(dict(body))
        ci_url = "https://" + "github" + ".com/xylo2/AIChromeExtension/actions"
        return {"ok": True, "output": "To origin/main\n * main -> main", "ci_url": ci_url}
    return None

def _handle_post(handler: BaseHTTPRequestHandler, state: Dict[str, Any]) -> None:
    """Traite les routes POST en relayant /process-clipboard au vrai StatusServer."""
    length = int(handler.headers.get("Content-Length", "0") or "0")
    raw_bytes = handler.rfile.read(length)
    body = json.loads(raw_bytes.decode("utf-8") or "{}")
    p = handler.path
    git_res = _handle_git_post(p, body, state)
    if git_res is not None:
        _send_cors_json(handler, git_res)
        return
    if p.startswith("/shutdown") or p.startswith("/e2e-restart"):
        state["watcher_stopped"] = p.startswith("/shutdown")
        _send_cors_json(handler, {"ok": True, "status": "stopping" if state["watcher_stopped"] else "running"})
        return
    if p.startswith("/run-tests-start") or p.startswith("/run-tests-stop"):
        _send_cors_json(handler, {"ok": True, "started": True})
        return
    if p.startswith("/resolve-requested-files"):
        paths = list(body.get("paths") or [])
        state["resolved_requests"].append(paths)
        _send_cors_json(handler, {"ok": True, "filename": "requested_files.txt", "file_count": len(paths), "found_paths": paths, "related_test_paths": [], "missing_paths": [], "content": "# README\n"})
        return
    if p.startswith("/toggle-file-lock"):
        state["locked_files"].append(str(body.get("file", "")))
        _send_cors_json(handler, {"ok": True, "locked": True, "locked_files": state["locked_files"], "last_event": state["last_event"], "recent_events": state["recent_events"]})
        return
    if p.startswith("/todo-file"):
        state["saved_todos"].append(str(body.get("content", "")))
        _send_cors_json(handler, {"ok": True, "filename": "TODO.md", "message": "Enregistré"})
        return
    if p.startswith("/export-project"):
        state["exported_modes"].append(str(body.get("mode", "full")))
        _send_cors_json(handler, {"ok": True, "filename": "tools_skeleton_export.txt", "content": "=== EXPORT ===\n", "file_count": 10, "estimated_tokens": 2000})
        return
    state["clipboard_payloads"].append(str(body.get("text", "")))
    _send_cors_json(handler, _proxy_to_real_server(handler, state, "POST", raw_bytes))

class _QuietThreadingHTTPServer(ThreadingHTTPServer):
    """Serveur HTTP silencieux lors des coupures de socket navigateur."""

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)

def start_e2e_mock_server() -> Tuple[ThreadingHTTPServer, int, Dict[str, Any]]:
    """Démarre le serveur HTTP E2E adossé au vrai StatusServer."""
    state = make_initial_state()

    class _Handler(BaseHTTPRequestHandler):
        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.end_headers()

        def do_GET(self) -> None:
            _handle_get(self, state)

        def do_POST(self) -> None:
            _handle_post(self, state)

        def log_message(self, _fmt: str, *_args: object) -> None:
            return

    srv = _QuietThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, int(srv.server_address[1]), state
