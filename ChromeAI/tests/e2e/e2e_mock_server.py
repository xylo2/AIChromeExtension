# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Serveur HTTP local simulant la page IA et StatusServer pour les tests E2E Chromium."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from typing import Any, Dict, List, Tuple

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
    """Charge tous les fichiers réels de ChromeAI/prompts/ pour le serveur E2E."""
    items: List[Dict[str, Any]] = []
    if not PROMPTS_DIR.is_dir():
        return items
    for md_path in sorted(PROMPTS_DIR.glob("*.md")):
        lines = md_path.read_text(encoding="utf-8").splitlines()
        label = lines[0].lstrip("#").strip() if lines else md_path.stem
        body = "\n".join(lines[1:]).strip()
        items.append({
            "id": md_path.stem,
            "kind": "manual" if md_path.stem[:2].isdigit() else "auto",
            "label": label,
            "filename": md_path.name,
            "content": body,
        })
    return items

def make_initial_state() -> Dict[str, Any]:
    """Construit l'état mutable partagé entre les routes du serveur mock."""
    return {
        "clipboard_payloads": [],
        "resolved_requests": [],
        "locked_files": [],
        "git_diffs": [],
        "git_commits": [],
        "saved_todos": [],
        "exported_modes": [],
        "has_syntax_error": False,
        "processed_seq": 0,
        "last_event": None,
        "recent_events": [],
    }
def _send_cors_json(handler: BaseHTTPRequestHandler, payload: Dict[str, Any]) -> None:
    """Envoie une réponse JSON UTF-8 avec en-têtes CORS ouverts."""
    data = json.dumps(payload).encode("utf-8")
    handler.send_response(200)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    handler.wfile.write(data)

def _handle_get(handler: BaseHTTPRequestHandler, state: Dict[str, Any]) -> None:
    """Traite les routes GET (/status, /prompt-templates, /todo-file, /export-*, /git-status)."""
    p = handler.path
    if p.startswith("/status"):
        _send_cors_json(handler, {
            "status": "running", "target_dir": "C:\\git", "active_project": "tools",
            "pid": 9999, "has_git": True, "has_run_tests_clip": True,
            "has_todo": True, "has_exporter": True,
            "has_syntax_error": state["has_syntax_error"], "locked_files": state["locked_files"],
            "last_event": state["last_event"], "recent_events": state["recent_events"],
            "processed_seq": state["processed_seq"],
        })
        return
    if p.startswith("/prompt-templates"):
        _send_cors_json(handler, {"ok": True, "templates": _load_real_templates()})
        return
    if p.startswith("/todo-file"):
        _send_cors_json(handler, {"ok": True, "filename": "TODO.md", "content": "- [ ] Tâche initiale\n", "files": [{"path": "TODO.md", "label": "TODO.md"}]})
        return
    if p.startswith("/export-folders"):
        _send_cors_json(handler, {"ok": True, "folders": ["ChromeAI", "watch_clipboard"], "extras": []})
        return
    if p.startswith("/export-preview"):
        _send_cors_json(handler, {"ok": True, "modes": {"skeleton": {"files": 10, "tokens": 2000}, "code": {"files": 10, "tokens": 8000}, "tests": {"files": 5, "tokens": 4000}, "full": {"files": 15, "tokens": 12000}}})
        return
    if p.startswith("/git-status"):
        _send_cors_json(handler, {"ok": True, "entries": [{"status": "M", "path": "ChromeAI/popup.js"}]})
        return
    if p.startswith("/last-syntax-error"):
        _send_cors_json(handler, {"ok": True, "syntax_error": {"file": "tools/bad.py", "line": 2, "message": "SyntaxError", "snippet": "> 2: def x(:"}})
        return
    handler.send_response(200)
    handler.send_header("Content-Type", "text/html; charset=utf-8")
    handler.end_headers()
    handler.wfile.write(PAGE_HTML.encode("utf-8"))

def _handle_post(handler: BaseHTTPRequestHandler, state: Dict[str, Any]) -> None:
    """Traite les routes POST (fichiers, verrou, Git, TODO et Export)."""
    length = int(handler.headers.get("Content-Length", "0") or "0")
    body = json.loads(handler.rfile.read(length).decode("utf-8") or "{}")
    p = handler.path
    if p.startswith("/resolve-requested-files"):
        paths = list(body.get("paths") or [])
        state["resolved_requests"].append(paths)
        _send_cors_json(handler, {"ok": True, "filename": "requested_files.txt", "file_count": len(paths), "found_paths": paths, "related_test_paths": [], "missing_paths": [], "content": "# README\n"})
        return
    if p.startswith("/toggle-file-lock"):
        state["locked_files"].append(str(body.get("file", "")))
        _send_cors_json(handler, {"ok": True, "locked": True, "locked_files": state["locked_files"], "last_event": state["last_event"], "recent_events": state["recent_events"]})
        return
    if p.startswith("/git-diff"):
        state["git_diffs"].append(list(body.get("files") or []))
        _send_cors_json(handler, {"ok": True, "filename": "git_changes.diff.txt", "content": "diff --git a/x b/x\n+ok\n"})
        return
    if p.startswith("/git-commit"):
        state["git_commits"].append(str(body.get("message", "")))
        _send_cors_json(handler, {"ok": True, "output": "[main 1234567] commit ok"})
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
    state["processed_seq"] += 2
    state["last_event"] = "[OK] tools/e2e_browser_ok.py"
    state["recent_events"] = ["[OK] tools/e2e_part.py", "[OK] tools/e2e_browser_ok.py"]
    hdrs = ["tools/e2e_part.py | 1/2", "tools/e2e_browser_ok.py"]
    _send_cors_json(handler, {"ok": True, "updated": 2, "processed_seq": state["processed_seq"], "last_event": state["last_event"], "recent_events": state["recent_events"], "processed_headers": hdrs, "processed_header_counts": {h: 1 for h in hdrs}})

def start_e2e_mock_server() -> Tuple[ThreadingHTTPServer, int, Dict[str, Any]]:
    """Démarre le serveur HTTP E2E et retourne (serveur, port, état_partagé)."""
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

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, int(srv.server_address[1]), state
