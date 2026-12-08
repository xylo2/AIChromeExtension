# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Opérations Git locales : status, diff compact, pré-commit, commit et push."""

import os
from pathlib import Path
import re
import subprocess
from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.git_precommit import (
    collect_tracked_diff,
    filter_valid_git_paths,
    is_noisy_diff_file,
    normalize_modified_text_files,
    repair_urls_before_commit,
    summarize_untracked_test,
)


class GitOperations:
    """Encapsule les opérations Git locales (status, diff -U2, commit, push)."""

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
        self._run = run_fn

    def _resolve_root(self) -> Optional[str]:
        """Résout la racine du dépôt Git en utilisant la surcharge éventuelle."""
        if self._find_git_root_override is not None:
            return self._find_git_root_override()
        return self.find_git_root()

    def find_git_root(self) -> Optional[str]:
        """Détecte la racine du dépôt Git parent via git rev-parse."""
        base_real: str = os.path.realpath(self.target_dir)
        try:
            proc = self._run(
                ["git", "-c", "safe.directory=*", "rev-parse", "--show-toplevel"],
                cwd=base_real, capture_output=True, text=True,
                encoding="utf-8", errors="replace", timeout=10, check=False,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                return os.path.realpath(proc.stdout.strip())
        except Exception:
            pass
        return None
    def status_entries(self) -> Tuple[bool, List[Dict[str, str]], str]:
        """Retourne la liste des fichiers modifiés ou non suivis dans le dépôt."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, [], "Aucun dépôt Git détecté."
        base_real: str = os.path.realpath(self.target_dir)
        git_root_real: str = os.path.realpath(git_root)
        cmd: List[str] = [
            "git", "-c", "safe.directory=*", "-c", "core.quotePath=false",
            "status", "--porcelain", "-uall",
        ]
        same_root: bool = base_real.lower() == git_root_real.lower()
        if not same_root and self._is_within_allowed_roots(base_real, [git_root_real]):
            rel_sub: str = os.path.relpath(base_real, git_root_real).replace("\\", "/")
            if rel_sub and rel_sub != "." and not rel_sub.startswith(".."):
                cmd.extend(["--", rel_sub])
        proc = self._run(
            cmd, cwd=git_root_real, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False,
        )
        if proc.returncode != 0:
            err_msg: str = (proc.stderr or proc.stdout or "Erreur git status").strip()
            return False, [], err_msg
        entries: List[Dict[str, str]] = []
        for raw_line in proc.stdout.splitlines():
            if len(raw_line) >= 4:
                code: str = raw_line[:2].strip() or "M"
                rel_path: str = raw_line[3:].strip().strip('"').split(" -> ")[-1]
                if rel_path:
                    entries.append({"status": code, "path": rel_path.replace("\\", "/")})
        return True, entries, ""

    def diff_selected(self, files: List[str]) -> Tuple[bool, str, str]:
        """Génère le diff unifié compact (-U2) et le contenu des nouveaux fichiers."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "", "Aucun dépôt Git détecté."
        clean_files: List[str] = filter_valid_git_paths(git_root, files, self._is_within_allowed_roots)
        if not clean_files:
            return False, "", "Aucun fichier valide sélectionné."
        diffable: List[str] = [f for f in clean_files if not is_noisy_diff_file(f)]
        chunks: List[str] = []
        st_proc = self._run(
            ["git", "-c", "safe.directory=*", "status", "--short", "--", *clean_files],
            cwd=git_root, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False,
        )
        if st_proc.stdout.strip():
            chunks.append("=== GIT STATUS ===\n" + st_proc.stdout.strip())
        if diffable:
            chunks.extend(collect_tracked_diff(git_root, diffable, self._run))
        for rel in diffable:
            full_p: str = os.path.join(git_root, rel)
            ut_proc = self._run(
                ["git", "-c", "safe.directory=*", "ls-files", "--others", "--exclude-standard", "--", rel],
                cwd=git_root, capture_output=True, text=True, check=False,
            )
            if ut_proc.stdout.strip() and os.path.isfile(full_p):
                with open(full_p, "r", encoding="utf-8", errors="replace") as f_ut:
                    chunks.append(
                        f"=== NOUVEAU FICHIER : {rel} ===\n"
                        + summarize_untracked_test(rel, f_ut.read())
                    )
        body: str = "\n\n".join(chunks).strip()
        return True, (body or "Modifications sélectionnées sans diff textuel."), ""
    @staticmethod
    def format_push_error(raw_output: str) -> str:
        """Extrait le diagnostic principal et un conseil d'un échec push."""
        lines: List[str] = [ln.strip() for ln in raw_output.splitlines() if ln.strip()]
        if not lines:
            return "Échec de git push (sortie vide)."
        prefixes: Tuple[str, ...] = ("fatal:", "error:", "! [", "remote: error", "permission denied")
        important: List[str] = [ln for ln in lines if any(ln.lower().startswith(p) for p in prefixes)]
        summary: str = " | ".join(important[:2]) if important else lines[-1]
        low_out: str = raw_output.lower()
        if "terminal prompts disabled" in low_out or "could not read username" in low_out:
            summary += "\nConseil : exécutez `git config --global credential.helper manager` dans un terminal."
        return f"{summary}\n\nSortie complète Git :\n{raw_output.strip()}" if len(lines) > 1 else summary

    def _run_precommit_cleanup(
        self, git_root: str, target_files: Optional[List[str]] = None
    ) -> None:
        """Répare les URLs tronquées et nettoie les fichiers texte avant commit."""
        for root_cand in {Path(git_root).resolve(), Path(self.target_dir).resolve()}:
            if root_cand.is_dir():
                repair_urls_before_commit(root_cand)
        normalize_modified_text_files(
            git_root, self._run, self._is_within_allowed_roots, target_files
        )

    def repair_files_and_read_bundle(
        self, files: List[str]
    ) -> Tuple[bool, str, List[str], str]:
        """Répare les URLs et normalise les fichiers ciblés puis retourne leur contenu."""
        git_root: Optional[str] = self._resolve_root()
        base_root: str = git_root or os.path.realpath(self.target_dir)
        safe_files: List[str] = filter_valid_git_paths(
            base_root, files, self._is_within_allowed_roots
        )
        if not safe_files:
            return False, "", [], "Aucun fichier valide à réparer."
        self._run_precommit_cleanup(base_root, safe_files)
        sections: List[str] = []
        read_paths: List[str] = []
        for rel in safe_files:
            full_p: str = os.path.realpath(os.path.join(base_root, rel))
            if not os.path.isfile(full_p):
                continue
            with open(full_p, "r", encoding="utf-8", errors="replace") as f_in:
                sections.append(f"--- {rel} ---\n{f_in.read()}")
            read_paths.append(rel)
        if not sections:
            return False, "", [], "Aucun fichier existant trouvé sur disque."
        return True, "\n\n".join(sections), read_paths, ""
    def _execute_commit(
        self, git_root: str, env: Dict[str, str], message: str, files: Optional[List[str]]
    ) -> Tuple[bool, str]:
        """Indexe les fichiers ciblés et crée le commit Git."""
        clean_msg: str = message.strip()
        if not clean_msg:
            return False, "Message de commit vide."
        safe_files: List[str] = filter_valid_git_paths(
            git_root, files or [], self._is_within_allowed_roots
        )
        self._run_precommit_cleanup(git_root, safe_files or None)
        if safe_files:
            self._run(
                ["git", "-c", "safe.directory=*", "reset", "-q"],
                cwd=git_root, env=env, capture_output=True, timeout=15, check=False,
            )
            add_cmd: List[str] = ["git", "-c", "safe.directory=*", "add", "-A", "--", *safe_files]
        else:
            add_cmd = ["git", "-c", "safe.directory=*", "add", "-A"]
        add_proc = self._run(
            add_cmd, cwd=git_root, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=20, check=False,
        )
        if add_proc.returncode != 0:
            return False, (add_proc.stderr or add_proc.stdout or "Échec de git add.").strip()
        proc = self._run(
            ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg],
            cwd=git_root, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=25, check=False,
        )
        out: str = (proc.stdout or proc.stderr or "").strip()
        return (True, out) if proc.returncode == 0 else (False, out or "Échec de git commit.")

    def _execute_push(
        self, git_root: str, env: Dict[str, str], remote: str, branch: str
    ) -> Tuple[bool, str]:
        """Pousse la branche courante vers le dépôt distant validé."""
        clean_remote: str = (remote or "origin").strip() or "origin"
        clean_branch: str = (branch or "").strip()
        ref_re = re.compile(r"^[A-Za-z0-9._/-]+$")
        invalid_remote: bool = not ref_re.match(clean_remote) or clean_remote.startswith("-")
        invalid_branch: bool = bool(
            clean_branch and (not ref_re.match(clean_branch) or clean_branch.startswith("-"))
        )
        if invalid_remote or invalid_branch:
            return False, "Paramètres remote ou branch invalides."
        target_ref: str = clean_branch or "HEAD"
        if os.name == "nt" and not env.get("HOME") and env.get("USERPROFILE"):
            env["HOME"] = env["USERPROFILE"]
        p_pu = self._run(
            ["git", "-c", "safe.directory=*", "push", "-u", clean_remote, target_ref],
            cwd=git_root, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=55, check=False,
        )
        out_p: str = ((p_pu.stderr or "") + "\n" + (p_pu.stdout or "")).strip()
        if p_pu.returncode == 0:
            return True, out_p or f"Push effectué vers {clean_remote}/{target_ref}."
        return False, self.format_push_error(out_p)

    def commit_and_push(
        self,
        action: str,
        message: str = "",
        files: Optional[List[str]] = None,
        remote: str = "origin",
        branch: str = "",
    ) -> Tuple[bool, str]:
        """Exécute git add/commit ciblé ou git push vers le dépôt distant configuré."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "Aucun dépôt Git détecté."
        env: Dict[str, str] = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        if action == "commit":
            return self._execute_commit(git_root, env, message, files)
        if action == "push":
            return self._execute_push(git_root, env, remote, branch)
        return False, "Action Git inconnue."
