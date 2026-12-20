# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Point d'entrée de watch_clipboard (presse-papiers -> fichiers)."""

import argparse
import atexit
import os
import signal
import sys
from typing import List, Optional

_SCRIPT_DIR: str = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from clipboard_watcher.assembler import FileAssembler  # noqa: E402
from clipboard_watcher.config import WatcherConfig  # noqa: E402
from clipboard_watcher.daemon_guard import (  # noqa: E402
    InstanceLock,
    append_daemon_error,
    install_exception_hooks,
)
from clipboard_watcher.status_server import StatusServer  # noqa: E402
from clipboard_watcher.watcher import ClipboardWatcher  # noqa: E402

_STDERR_LOG_PATH: str = os.path.join(
    _SCRIPT_DIR, ".native_host", "watch_clipboard_stderr.log"
)

def _log_exit_diagnostic(reason: str) -> None:
    """Journalise la raison d'arrêt dans watch_clipboard_stderr.log."""
    append_daemon_error(_STDERR_LOG_PATH, "EXIT", reason)

def _install_exit_diagnostics() -> None:
    """Installe les hooks d'exceptions, atexit et signaux."""
    install_exception_hooks(_STDERR_LOG_PATH)
    atexit.register(_log_exit_diagnostic, "atexit déclenché")

    def _on_signal(signum: int, _frame: object) -> None:
        """Journalise la réception d'un signal système avant arrêt."""
        _log_exit_diagnostic(f"Signal reçu : {signum}")
        raise KeyboardInterrupt()

    for sig_name in ("SIGINT", "SIGTERM"):
        sig_val = getattr(signal, sig_name, None)
        if sig_val is not None:
            try:
                signal.signal(sig_val, _on_signal)
            except (OSError, ValueError):
                pass
def _resolve_default_api_token(
    explicit_token: Optional[str],
) -> str:
    """Résout le jeton API depuis CLI, env ou cache local."""
    if explicit_token is not None:
        return explicit_token.strip()
    env_tok: str = os.environ.get("WATCH_CLIPBOARD_TOKEN", "").strip()
    if env_tok:
        return env_tok
    token_file: str = os.path.join(
        _SCRIPT_DIR, ".native_host", "session_token.txt"
    )
    try:
        if os.path.isfile(token_file):
            with open(token_file, "r", encoding="utf-8") as f_tok:
                return f_tok.read().strip()
    except OSError:
        pass
    return ""

class ApplicationRunner:
    """Orchestre assembleur, watcher et serveur HTTP."""

    def __init__(
        self,
        target_dir: str,
        config_file: str = "config_watch_clipboard.ini",
        poll_interval: Optional[float] = None,
        port: Optional[int] = None,
        clear_on_startup: Optional[bool] = None,
        api_token: Optional[str] = None,
        allowed_origin: Optional[str] = None,
    ) -> None:
        """Initialise l'assembleur, le watcher et le serveur."""
        self.target_dir: str = target_dir
        self.config: WatcherConfig = self._load_config(
            config_file, poll_interval, port, clear_on_startup
        )
        self.assembler: FileAssembler = FileAssembler(
            base_dir=self.target_dir, config=self.config
        )
        self.watcher: ClipboardWatcher = ClipboardWatcher(
            base_dir=self.target_dir,
            assembler=self.assembler,
            config=self.config,
        )
        self.status_server: Optional[StatusServer] = (
            self._build_status_server(api_token, allowed_origin)
        )
        self.watcher.attach_status_server(self.status_server)
        lock_base: str = (
            self.target_dir
            if config_file == "missing.ini"
            else _SCRIPT_DIR
        )
        lock_name: str = f"watcher_{self.config.server_port}.lock"
        lock_file: str = os.path.join(
            lock_base, ".native_host", lock_name
        )
        self._instance_lock: InstanceLock = InstanceLock(lock_file)

    @staticmethod
    def _load_config(
        config_file: str,
        poll_interval: Optional[float],
        port: Optional[int],
        clear_on_startup: Optional[bool],
    ) -> WatcherConfig:
        """Charge config.ini et applique les surcharges CLI."""
        cfg: WatcherConfig = WatcherConfig(config_path=config_file)
        if poll_interval is not None:
            cfg.poll_interval = poll_interval
        if port is not None:
            cfg.server_port = port
        if clear_on_startup is not None:
            cfg.clear_on_startup = clear_on_startup
        return cfg

    def _build_status_server(
        self, api_token: Optional[str], allowed_origin: Optional[str]
    ) -> Optional[StatusServer]:
        """Instancie StatusServer si le serveur local est actif."""
        if not self.config.server_enabled:
            return None
        tok: str = _resolve_default_api_token(api_token)
        raw_orig = (
            allowed_origin
            if allowed_origin is not None
            else os.environ.get("WATCH_CLIPBOARD_ORIGIN", "")
        )
        return StatusServer(
            host=self.config.server_host,
            port=self.config.server_port,
            target_dir=self.target_dir,
            test_runner_path=self.config.test_runner_path,
            api_token=tok,
            allowed_origin=raw_orig.strip(),
            assembler=self.assembler,
        )

    def run(self) -> None:
        """Acquiert le verrou, démarre le serveur puis la boucle."""
        if not self._instance_lock.acquire():
            msg = (
                f"Instance déjà active sur le port "
                f"{self.config.server_port}"
            )
            _log_exit_diagnostic(msg)
            sys.exit(0)
        try:
            if (
                self.status_server is not None
                and not self.status_server.start()
            ):
                _log_exit_diagnostic("status_server.start() a échoué")
                sys.exit(1)
            try:
                self.watcher.start()
            finally:
                if self.status_server is not None:
                    self.status_server.stop()
        finally:
            self._instance_lock.release()

def _parse_cli_args(argv: List[str]) -> argparse.Namespace:
    """Analyse les arguments passés en ligne de commande."""
    parser = argparse.ArgumentParser(
        description="Surveille le presse-papiers et assemble les fichiers."
    )
    parser.add_argument(
        "positional_dir", nargs="?", default=None, help="Dossier cible"
    )
    parser.add_argument(
        "--dir", dest="opt_dir", default=None, help="Dossier cible explicite"
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=None,
        help="Intervalle de scrutation en secondes",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help="Port HTTP du serveur de statut",
    )
    parser.add_argument(
        "--no-clear",
        action="store_true",
        help="Ne pas vider le presse-papiers au démarrage",
    )
    parser.add_argument(
        "--api-token",
        default=None,
        help="Jeton d'authentification HTTP",
    )
    parser.add_argument(
        "--allowed-origin",
        default=None,
        help="Origine CORS autorisée",
    )
    args, _ = parser.parse_known_args(argv)
    return args

def main() -> None:
    """Point d'entrée CLI initialisant et exécutant ApplicationRunner."""
    _install_exit_diagnostics()
    parsed = _parse_cli_args(sys.argv[1:])
    destination: str = parsed.opt_dir or parsed.positional_dir or "."
    config_path: str = os.path.join(
        _SCRIPT_DIR, "config_watch_clipboard.ini"
    )
    app = ApplicationRunner(
        target_dir=destination,
        config_file=config_path,
        poll_interval=parsed.interval,
        port=parsed.port,
        clear_on_startup=False if parsed.no_clear else None,
        api_token=parsed.api_token,
        allowed_origin=parsed.allowed_origin,
    )
    app.run()

if __name__ == "__main__":
    main()
