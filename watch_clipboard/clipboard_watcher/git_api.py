# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Opérations Git locales : status, diff compact, commit et push."""

import os
import re
import subprocess
from typing import Any, Callable, Dict, List, Optional, Tuple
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
                new_grp = getattr(
                    subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200
                )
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
        cmd = [
            "git", "-c", "safe.directory=*", "rev-parse", "--show-toplevel"
        ]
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
            "git", "-c", "safe.directory=*", "-c", "core.quotePath=false",
            "status", "--porcelain", "-uall",
        ]
        is_sub: bool = (
            base_real.lower() != git_root_real.lower()
            and self._is_within_allowed_roots(base_real, [git_root_real])
        )
        if is_sub:
            rel_sub: str = os.path.relpath(
                base_real, git_root_real
            ).replace("\\", "/")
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
            err_txt = (proc.stderr or proc.stdout or "Erreur git status")
            return False, [], err_txt.strip()
        entries: List[Dict[str, str]] = []
        for raw in proc.stdout.splitlines():
            if len(raw) < 4:
                continue
            rel_path: str = raw[3:].strip().strip('"').split(" -> ")[-1]
            if rel_path:
                entries.append({
                    "status": raw[:2].strip() or "M",
                    "path": rel_path.replace("\\", "/"),
                })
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
        diffable: List[str] = []
        for fname in clean_files:
            if not is_noisy_diff_file(fname):
                diffable.append(fname)
        chunks: List[str] = []
        st_cmd = [
            "git", "-c", "safe.directory=*", "status", "--short",
            "--", *clean_files,
        ]
        st_proc = self._run(
            st_cmd, cwd=git_root, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False,
        )
        if st_proc.stdout.strip():
            chunks.append("=== GIT STATUS ===\n" + st_proc.stdout.strip())
        if diffable:
            chunks.extend(collect_tracked_diff(git_root, diffable, self._run))
            ut_cmd = [
                "git", "-c", "safe.directory=*", "-c", "core.quotepath=false",
                "ls-files", "--others", "--exclude-standard", "--", *diffable,
            ]
            ut_proc = self._run(
                ut_cmd, cwd=git_root, capture_output=True, text=True,
                encoding="utf-8", errors="replace", check=False,
            )
            untracked_set: set[str] = set()
            for raw_ut in (ut_proc.stdout or "").splitlines():
                clean_ut = raw_ut.strip().strip('"').replace("\\", "/")
                if clean_ut:
                    untracked_set.add(clean_ut)
            for rel in diffable:
                full_p: str = os.path.join(git_root, rel)
                rel_posix = rel.replace("\\", "/")
                if rel_posix in untracked_set and os.path.isfile(full_p):
                    with open(full_p, "r", encoding="utf-8", errors="replace") as f_ut:
                        summary = summarize_untracked_test(rel, f_ut.read())
                        chunks.append(f"=== NOUVEAU FICHIER : {rel} ===\n" + summary)
        body = "\n\n".join(chunks).strip()
        return True, (body or "Modifications sélectionnées sans diff textuel."), ""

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
        ok_e2e, err_e2e = verify_chrome_e2e_before_commit(
            git_root, safe_files or None
        )
        if not ok_e2e:
            return False, err_e2e
        self._run_precommit_cleanup(git_root, safe_files or None)
        if safe_files:
            self._run(
                ["git", "-c", "safe.directory=*", "reset", "-q"],
                cwd=git_root, env=env, capture_output=True,
                timeout=15, check=False,
            )
            add_cmd: List[str] = [
                "git", "-c", "safe.directory=*", "add", "-A", "--", *safe_files
            ]
        else:
            add_cmd = ["git", "-c", "safe.directory=*", "add", "-A"]
        add_proc = self._run(
            add_cmd, cwd=git_root, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=20, check=False,
        )
        if add_proc.returncode != 0:
            err_add = add_proc.stderr or add_proc.stdout or "Échec de git add."
            return False, err_add.strip()
        proc = self._run(
            ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg],
            cwd=git_root, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=25, check=False,
        )
        out: str = (proc.stdout or proc.stderr or "").strip()
        return (True, out) if proc.returncode == 0 else (False, out or "Échec commit.")

    def resolve_ci_url(self, remote: str = "origin") -> str:
        """Déduit l'URL GitHub Actions depuis le remote Git configuré."""
        git_root: Optional[str] = self._resolve_root()
        clean_remote: str = (remote or "origin").strip() or "origin"
        if not git_root or not re.match(r"^[A-Za-z0-9._-]+$", clean_remote):
            return ""
        proc = self._run(
            ["git", "-c", "safe.directory=*", "remote", "get-url", clean_remote],
            cwd=git_root, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=10, check=False,
        )
        raw_url: str = (proc.stdout or "").strip() if proc.returncode == 0 else ""
        pat = r"github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$"
        match = re.search(pat, raw_url, re.IGNORECASE)
        gh_base: str = "https://" + "github" + ".com/"
        return f"{gh_base}{match.group(1)}/actions" if match else ""

    def _execute_push(
        self, git_root: str, env: Dict[str, str], remote: str, branch: str
    ) -> Tuple[bool, str]:
        """Pousse la branche courante vers le dépôt distant validé."""
        clean_remote = (remote or "origin").strip() or "origin"
        clean_branch = (branch or "").strip()
        ref_re = re.compile(r"^[A-Za-z0-9._/-]+$")
        bad_remote = not ref_re.match(clean_remote) or clean_remote.startswith("-")
        bad_branch = bool(
            clean_branch
            and (not ref_re.match(clean_branch) or clean_branch.startswith("-"))
        )
        if bad_remote or bad_branch:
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
        """Exécute git add/commit ciblé ou git push vers le remote."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "Aucun dépôt Git détecté."
        env: Dict[str, str] = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        if action == "commit":
            return self._execute_commit(git_root, env, message, files)
        if action == "push":
            return self._execute_push(git_root, env, remote, branch)
        return False, "Action Git inconnue."
