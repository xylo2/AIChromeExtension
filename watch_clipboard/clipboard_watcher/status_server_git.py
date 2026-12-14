# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Délégation Git et Export pour _StatusRequestHandler."""

import subprocess
from typing import Dict, List, Optional, Tuple
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.git_api import GitOperations

class StatusGitExportMixin:
    """Méthodes Git et Export extraites de _StatusRequestHandler."""

    def _git_ops(self, project: str = "") -> GitOperations:
        """Instancie le contrôleur des opérations Git locales."""
        proj_dir: str = self._resolve_project_dir(project)
        override_fn = None if project else self._find_git_root
        return GitOperations(
            proj_dir, self._is_within_allowed_roots, override_fn, subprocess.run
        )

    def _find_git_root(self, project: str = "") -> Optional[str]:
        """Retourne la racine du dépôt Git associé au projet actif."""
        proj_dir: str = self._resolve_project_dir(project)
        ops = GitOperations(
            proj_dir, self._is_within_allowed_roots, None, subprocess.run
        )
        return ops.find_git_root()

    def _git_status_entries(
        self, project: str = ""
    ) -> Tuple[bool, List[Dict[str, str]], str]:
        """Récupère les entrées git status du projet actif."""
        return self._git_ops(project).status_entries()

    def _git_diff_selected(
        self, files: List[str], project: str = ""
    ) -> Tuple[bool, str, str]:
        """Construit le diff compact des fichiers sélectionnés."""
        return self._git_ops(project).diff_selected(files)

    def _git_repair_and_read(
        self, files: List[str], project: str = ""
    ) -> Tuple[bool, str, List[str], str]:
        """Répare les URLs sur les fichiers et retourne le bundle relu."""
        return self._git_ops(project).repair_files_and_read_bundle(files)

    @staticmethod
    def _format_git_push_error(raw_output: str) -> str:
        """Formate le message d'erreur retourné lors d'un échec push."""
        return GitOperations.format_push_error(raw_output)

    def _git_commit_and_push(
        self,
        action: str,
        message: str = "",
        files: Optional[List[str]] = None,
        remote: str = "origin",
        branch: str = "",
        project: str = "",
    ) -> Tuple[bool, str]:
        """Exécute un commit ou un push Git sur le dépôt du projet actif."""
        return self._git_ops(project).commit_and_push(
            action, message, files, remote, branch
        )

    def _exporter(self, project: str = "") -> ProjectExportRunner:
        """Instancie l'exécuteur d'export pour le projet actif."""
        return ProjectExportRunner(
            self._resolve_project_dir(project), subprocess.run
        )
