# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""
Point d'entrée de watch_clipboard (synchronisation presse-papiers -> fichiers).
"""

import argparse
import atexit
import datetime
import os
import signal
import sys
import traceback
from typing import List, Optional
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import StatusServer
from clipboard_watcher.watcher import ClipboardWatcher


def _log_exit_diagnostic(reason: str) -> None:
    """Journalise la raison et la pile d'appel d'arrêt dans watch_clipboard_stderr.log."""
    script_dir: str = os.path.dirname(os.path.abspath(__file__))
    log_path: str = os.path.join(script_dir, ".native_host", "watch_clipboard_stderr.log")
    try:
        os.makedirs(os.path.dirname(log_path), exist_ok=True)
        ts: str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        stack_txt: str = "".join(traceback.format_stack())
        with open(log_path, "a", encoding="utf-8") as f_log:
            f_log.write(f"\n[{ts}] EXIT PID={os.getpid()} : {reason}\n{stack_txt}\n")
    except OSError:
        pass


def _install_exit_diagnostics() -> None:
    """Installe les hooks atexit et signaux pour diagnostiquer tout arrêt imprévu."""
    atexit.register(_log_exit_diagnostic, "atexit déclenché")

    def _on_signal(signum: int, _frame: object) -> None:
        _log_exit_diagnostic(f"Signal reçu : {signum}")
        raise KeyboardInterrupt()

    for sig_name in ("SIGINT", "SIGTERM"):
        sig_val = getattr(signal, sig_name, None)
        if sig_val is not None:
            try:
                signal.signal(sig_val, _on_signal)
            except (OSError, ValueError):
                pass
def _resolve_default_api_token(explicit_token: Optional[str]) -> str:
    """Résout le jeton API depuis l'argument CLI, l'environnement ou le cache local."""
    if explicit_token is not None:
        return explicit_token.strip()
    env_tok: str = os.environ.get("WATCH_CLIPBOARD_TOKEN", "").strip()
    if env_tok:
        return env_tok
    script_dir: str = os.path.dirname(os.path.abspath(__file__))
    token_file: str = os.path.join(script_dir, ".native_host", "session_token.txt")
    try:
        if os.path.isfile(token_file):
            with open(token_file, "r", encoding="utf-8") as f_tok:
                return f_tok.read().strip()
    except OSError:
        pass
    return ""


class ApplicationRunner:
    """Orchestre l'initialisation des composants, le serveur HTTP et la surveillance."""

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
        """Configure et instancie l'assembleur, le watcher et le serveur de statut."""
        self.target_dir: str = target_dir
        self.config: WatcherConfig = self._load_config(config_file, poll_interval, port, clear_on_startup)
        self.assembler: FileAssembler = FileAssembler(base_dir=self.target_dir, config=self.config)
        self.watcher: ClipboardWatcher = ClipboardWatcher(base_dir=self.target_dir, assembler=self.assembler, config=self.config)
        self.status_server: Optional[StatusServer] = self._build_status_server(api_token, allowed_origin)

    @staticmethod
    def _load_config(
        config_file: str,
        poll_interval: Optional[float],
        port: Optional[int],
        clear_on_startup: Optional[bool],
    ) -> WatcherConfig:
        """Charge config.ini et applique les surcharges CLI fournies."""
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
        """Instancie StatusServer si le serveur HTTP local est activé."""
        if not self.config.server_enabled:
            return None
        tok: str = _resolve_default_api_token(api_token)
        raw_orig = allowed_origin if allowed_origin is not None else os.environ.get("WATCH_CLIPBOARD_ORIGIN", "")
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
        """Démarre le serveur HTTP de statut puis la boucle principale de scrutation."""
        if self.status_server is not None and not self.status_server.start():
            _log_exit_diagnostic("status_server.start() a retourné False")
            sys.exit(1)
        try:
            self.watcher.start()
        finally:
            if self.status_server is not None:
                self.status_server.stop()


def _parse_cli_args(argv: List[str]) -> argparse.Namespace:
    """Analyse les arguments passés en ligne de commande."""
    parser = argparse.ArgumentParser(description="Surveille le presse-papiers et assemble les fichiers.")
    parser.add_argument("positional_dir", nargs="?", default=None, help="Dossier cible")
    parser.add_argument("--dir", dest="opt_dir", default=None, help="Dossier cible explicite")
    parser.add_argument("--interval", type=float, default=None, help="Intervalle de scrutation en secondes")
    parser.add_argument("--port", type=int, default=None, help="Port HTTP du serveur de statut")
    parser.add_argument("--no-clear", action="store_true", help="Ne pas vider le presse-papiers au démarrage")
    parser.add_argument("--api-token", default=None, help="Jeton d'authentification HTTP")
    parser.add_argument("--allowed-origin", default=None, help="Origine CORS autorisée")
    args, _ = parser.parse_known_args(argv)
    return args


def main() -> None:
    """Point d'entrée CLI initialisant et exécutant ApplicationRunner."""
    _install_exit_diagnostics()
    parsed = _parse_cli_args(sys.argv[1:])
    destination: str = parsed.opt_dir or parsed.positional_dir or "."
    script_dir: str = os.path.dirname(os.path.abspath(__file__))
    config_path: str = os.path.join(script_dir, "config_watch_clipboard.ini")
    app: ApplicationRunner = ApplicationRunner(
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
