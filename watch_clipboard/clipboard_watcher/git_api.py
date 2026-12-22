# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Opérations Git locales : status, diff compact, commit et push."""

import os
import subprocess
from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.git_ci_helper import (
    execute_git_push,
    resolve_remote_ci_url,
)
from clipboard_watcher.git_precommit import (
    collect_project_docs_sections,
    collect_tracked_diff,
    filter_valid_git_paths,
    format_git_push_diagnostic,
    is_noisy_diff_file,
    normalize_modified_text_files,
    read_repaired_files_sections,
    summarize_untracked_test,
    verify_chrome_e2e_before_commit,
)
from clipboard_watcher.git_precommit_docs import build_selected_diff_text


class GitOperations:
    """Encapsule les opérations Git locales (status, diff, commit)."""

    def __init__(
        self,
        target_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
        find_git_root_fn: Optional[Callable[[], Optional[str]]] = None,
        run_fn: Callable[..., Any] = subprocess.run,
    ) -> None:
        """Initialise les opérations Git sur le répertoire cible."""
        self.target_dir: str = target_dir
        self._is_within_allowed_roots = is_within_roots_fn
        self._find_git_root_override = find_git_root_fn
        self._raw_run = run_fn

    def _run(self, cmd: List[str], **kwargs: Any) -> Any:
        """Exécute git en processus isolé pour préserver le pipe."""
        if self._raw_run is subprocess.run:
            kwargs.setdefault("stdin", subprocess.DEVNULL)
            env: Dict[str, str] = dict(kwargs.get("env") or os.environ)
            env.setdefault("GIT_TERMINAL_PROMPT", "0")
            kwargs["env"] = env
            if os.name == "nt":
                no_win = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
                new_grp = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
                kwargs.setdefault("creationflags", no_win | new_grp)
        return self._raw_run(cmd, **kwargs)

    def _resolve_root(self) -> Optional[str]:
        """Résout la racine du dépôt Git avec la surcharge éventuelle."""
        if self._find_git_root_override is not None:
            return self._find_git_root_override()
        return self.find_git_root()

    def find_git_root(self) -> Optional[str]:
        """Détecte la racine du dépôt Git parent via git rev-parse."""
        base_real: str = os.path.realpath(self.target_dir)
        cmd = ["git", "-c", "safe.directory=*", "rev-parse", "--show-toplevel"]
        try:
            proc = self._run(
                cmd,
                cwd=base_real,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=10,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                return os.path.realpath(proc.stdout.strip())
        except Exception:
            pass
        return None

    def status_entries(self) -> Tuple[bool, List[Dict[str, str]], str]:
        """Retourne les fichiers modifiés ou non suivis dans le dépôt."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, [], "Aucun dépôt Git détecté."
        base_real: str = os.path.realpath(self.target_dir)
        git_root_real: str = os.path.realpath(git_root)
        cmd: List[str] = [
            "git",
            "-c",
            "safe.directory=*",
            "-c",
            "core.quotePath=false",
            "status",
            "--porcelain",
            "-uall",
        ]
        is_sub: bool = (
            base_real.lower() != git_root_real.lower()
            and self._is_within_allowed_roots(base_real, [git_root_real])
        )
        if is_sub:
            rel_sub: str = os.path.relpath(base_real, git_root_real).replace("\\", "/")
            if rel_sub and rel_sub != "." and not rel_sub.startswith(".."):
                cmd.extend(["--", rel_sub])
        proc = self._run(
            cmd,
            cwd=git_root_real,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
            check=False,
        )
        if proc.returncode != 0:
            err_txt = proc.stderr or proc.stdout or "Erreur git status"
            return False, [], err_txt.strip()
        entries: List[Dict[str, str]] = []
        for raw in proc.stdout.splitlines():
            if len(raw) < 4:
                continue
            rel_path: str = raw[3:].strip().strip('"').split(" -> ")[-1]
            if rel_path:
                entries.append(
                    {
                        "status": raw[:2].strip() or "M",
                        "path": rel_path.replace("\\", "/"),
                    }
                )
        return True, entries, ""

    def diff_selected(self, files: List[str]) -> Tuple[bool, str, str]:
        """Génère le diff unifié compact (-U2) et les nouveaux fichiers."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "", "Aucun dépôt Git détecté."
        clean_files: List[str] = filter_valid_git_paths(
            git_root, files, self._is_within_allowed_roots
        )
        if not clean_files:
            return False, "", "Aucun fichier valide sélectionné."
        body: str = build_selected_diff_text(
            git_root,
            clean_files,
            self._run,
            is_noisy_diff_file,
            collect_tracked_diff,
            summarize_untracked_test,
        )
        return True, body, ""

    def build_commit_context_bundle(
        self, files: Optional[List[str]] = None
    ) -> Tuple[bool, str, str]:
        """Consolide diff et documentation projet avant commit."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "", "Aucun dépôt Git détecté."
        target_files: List[str] = list(files or [])
        if not target_files:
            for entry in self.status_entries()[1]:
                if entry.get("path"):
                    target_files.append(entry["path"])
        sections: List[str] = []
        if target_files:
            ok_d, diff_txt, _ = self.diff_selected(target_files)
            if ok_d and diff_txt:
                sections.append(diff_txt)
        docs = collect_project_docs_sections(
            self.target_dir, self._is_within_allowed_roots
        )
        sections.extend(docs)
        return True, "\n\n".join(sections).strip(), ""

    @staticmethod
    def format_push_error(raw_output: str) -> str:
        """Extrait le diagnostic principal et un conseil d'un échec push."""
        return format_git_push_diagnostic(raw_output)

    def _run_precommit_cleanup(
        self, git_root: str, target_files: Optional[List[str]] = None
    ) -> None:
        """Nettoie les fins de ligne et espaces sur les fichiers ciblés."""
        normalize_modified_text_files(
            git_root, self._run, self._is_within_allowed_roots, target_files
        )

    def repair_files_and_read_bundle(
        self, files: List[str]
    ) -> Tuple[bool, str, List[str], str]:
        """Normalise les fichiers ciblés puis retourne leur contenu."""
        base_root: str = self._resolve_root() or os.path.realpath(self.target_dir)
        safe_files: List[str] = filter_valid_git_paths(
            base_root, files, self._is_within_allowed_roots
        )
        if not safe_files:
            return False, "", [], "Aucun fichier valide à réparer."
        self._run_precommit_cleanup(base_root, safe_files)
        sections, read_paths = read_repaired_files_sections(base_root, safe_files)
        if sections:
            return True, "\n\n".join(sections), read_paths, ""
        return False, "", [], "Aucun fichier existant trouvé sur disque."

    def _execute_commit(
        self,
        git_root: str,
        env: Dict[str, str],
        message: str,
        files: Optional[List[str]],
    ) -> Tuple[bool, str]:
        """Vérifie le marqueur E2E ChromeAI, indexe et crée le commit."""
        clean_msg: str = message.strip()
        if not clean_msg:
            return False, "Message de commit vide."
        safe_files: List[str] = filter_valid_git_paths(
            git_root, files or [], self._is_within_allowed_roots
        )
        if files and not safe_files:
            return False, "Aucun fichier valide sélectionné pour le commit."
        ok_e2e, err_e2e = verify_chrome_e2e_before_commit(git_root, safe_files or None)
        if not ok_e2e:
            return False, err_e2e
        self._run_precommit_cleanup(git_root, safe_files or None)
        if safe_files:
            self._run(
                ["git", "-c", "safe.directory=*", "reset", "-q"],
                cwd=git_root,
                env=env,
                capture_output=True,
                timeout=15,
                check=False,
            )
            add_cmd = ["git", "-c", "safe.directory=*", "add", "-A", "--", *safe_files]
        else:
            add_cmd = ["git", "-c", "safe.directory=*", "add", "-A"]
        add_proc = self._run(
            add_cmd,
            cwd=git_root,
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
            check=False,
        )
        if add_proc.returncode != 0:
            err_add = add_proc.stderr or add_proc.stdout or "Échec de git add."
            return False, err_add.strip()
        proc = self._run(
            ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg],
            cwd=git_root,
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=25,
            check=False,
        )
        out: str = (proc.stdout or proc.stderr or "").strip()
        return (True, out) if proc.returncode == 0 else (False, out or "Échec commit.")

    def resolve_ci_url(self, remote: str = "origin") -> str:
        """Déduit l'URL GitHub Actions depuis le remote Git configuré."""
        return resolve_remote_ci_url(self._resolve_root(), self._run, remote)

    def commit_and_push(
        self,
        action: str,
        message: str = "",
        files: Optional[List[str]] = None,
        remote: str = "origin",
        branch: str = "",
    ) -> Tuple[bool, str]:
        """Exécute git add/commit ciblé ou git push vers le remote."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "Aucun dépôt Git détecté."
        env: Dict[str, str] = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        if action == "commit":
            return self._execute_commit(git_root, env, message, files)
        if action == "push":
            return execute_git_push(
                git_root, env, remote, branch, self._run, self.format_push_error
            )
        return False, "Action Git inconnue."
