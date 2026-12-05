# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Façade de rétrocompatibilité déléguant la gestion de session à LiveTestManager."""

from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.test_runner_api import LiveTestManager


class TestRunSessionManager:
    """Délègue l'exécution en direct des tests à LiveTestManager."""

    def __init__(
        self,
        target_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
    ) -> None:
        """Initialise le gestionnaire de session sur le répertoire cible."""
        self.target_dir: str = target_dir
        self._is_within_roots = is_within_roots_fn
        self._manager: LiveTestManager = LiveTestManager()

    def get_status(self, offset: int = 0) -> Dict[str, Any]:
        """Retourne l'état courant du flux de sortie des tests."""
        return self._manager.get_stream_snapshot(offset)

    def stop_session(self) -> Dict[str, Any]:
        """Interrompt immédiatement le processus de tests en cours."""
        stopped, message = self._manager.stop()
        return {"ok": True, "stopped": stopped, "message": message}
