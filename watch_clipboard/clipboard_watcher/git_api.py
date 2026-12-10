# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Opérations Git locales : status, diff compact, pré-commit, commit et push."""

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
        self._raw_run = run_fn

    def _run(self, cmd: List[str], **kwargs: Any) -> Any:
        """Exécute git en processus isolé pour préserver le pipe et le watcher."""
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
        cmd: List[str] = ["git", "-c", "safe.directory=*", "-c", "core.quotePath=false", "status", "--porcelain", "-uall"]
        if base_real.lower() != git_root_real.lower() and self._is_within_allowed_roots(base_real, [git_root_real]):
            rel_sub: str = os.path.relpath(base_real, git_root_real).replace("\\", "/")
            if rel_sub and rel_sub != "." and not rel_sub.startswith(".."):
                cmd.extend(["--", rel_sub])
        proc = self._run(cmd, cwd=git_root_real, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15, check=False)
        if proc.returncode != 0:
            return False, [], (proc.stderr or proc.stdout or "Erreur git status").strip()
        entries: List[Dict[str, str]] = []
        for raw_line in proc.stdout.splitlines():
            if len(raw_line) >= 4:
                rel_path: str = raw_line[3:].strip().strip('"').split(" -> ")[-1]
                if rel_path:
                    entries.append({"status": raw_line[:2].strip() or "M", "path": rel_path.replace("\\", "/")})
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
        st_proc = self._run(["git", "-c", "safe.directory=*", "status", "--short", "--", *clean_files], cwd=git_root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15, check=False)
        if st_proc.stdout.strip():
            chunks.append("=== GIT STATUS ===\n" + st_proc.stdout.strip())
        if diffable:
            chunks.extend(collect_tracked_diff(git_root, diffable, self._run))
            ut_proc = self._run(["git", "-c", "safe.directory=*", "-c", "core.quotepath=false", "ls-files", "--others", "--exclude-standard", "--", *diffable], cwd=git_root, capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
            untracked_set = {ln.strip().strip('"').replace("\\", "/") for ln in (ut_proc.stdout or "").splitlines() if ln.strip()}
            for rel in diffable:
                if rel.replace("\\", "/") in untracked_set:
                    full_p: str = os.path.join(git_root, rel)
                    if os.path.isfile(full_p):
                        with open(full_p, "r", encoding="utf-8", errors="replace") as f_ut:
                            chunks.append(f"=== NOUVEAU FICHIER : {rel} ===\n" + summarize_untracked_test(rel, f_ut.read()))
        return True, ("\n\n".join(chunks).strip() or "Modifications sélectionnées sans diff textuel."), ""
    def build_commit_context_bundle(self, files: Optional[List[str]] = None) -> Tuple[bool, str, str]:
        """Consolide le diff courant et la documentation projet pour vérification avant commit."""
        git_root: Optional[str] = self._resolve_root()
        if not git_root:
            return False, "", "Aucun dépôt Git détecté."
        target_files: List[str] = list(files or [])
        if not target_files:
            ok_st, entries, err_st = self.status_entries()
            if not ok_st:
                return False, "", err_st
            target_files = [e["path"] for e in entries if e.get("path")]
        sections: List[str] = []
        if target_files:
            ok_d, diff_txt, _ = self.diff_selected(target_files)
            if ok_d and diff_txt:
                sections.append(diff_txt)
        sections.extend(collect_project_docs_sections(self.target_dir, self._is_within_allowed_roots))
        return True, "\n\n".join(sections).strip(), ""

    @staticmethod
    def format_push_error(raw_output: str) -> str:
        """Extrait le diagnostic principal et un conseil d'un échec push."""
        return format_git_push_diagnostic(raw_output)

    def _run_precommit_cleanup(self, git_root: str, target_files: Optional[List[str]] = None) -> None:
        """Nettoie les fins de ligne et espaces traînants sur les fichiers ciblés."""
        normalize_modified_text_files(git_root, self._run, self._is_within_allowed_roots, target_files)

    def repair_files_and_read_bundle(self, files: List[str]) -> Tuple[bool, str, List[str], str]:
        """Normalise les fichiers ciblés puis retourne leur contenu."""
        git_root: Optional[str] = self._resolve_root()
        base_root: str = git_root or os.path.realpath(self.target_dir)
        safe_files: List[str] = filter_valid_git_paths(base_root, files, self._is_within_allowed_roots)
        if not safe_files:
            return False, "", [], "Aucun fichier valide à réparer."
        self._run_precommit_cleanup(base_root, safe_files)
        sections, read_paths = read_repaired_files_sections(base_root, safe_files)
        return (True, "\n\n".join(sections), read_paths, "") if sections else (False, "", [], "Aucun fichier existant trouvé sur disque.")

    def _execute_commit(self, git_root: str, env: Dict[str, str], message: str, files: Optional[List[str]]) -> Tuple[bool, str]:
        """Indexe les fichiers ciblés et crée le commit Git."""
        clean_msg: str = message.strip()
        if not clean_msg:
            return False, "Message de commit vide."
        safe_files: List[str] = filter_valid_git_paths(git_root, files or [], self._is_within_allowed_roots)
        if files and not safe_files:
            return False, "Aucun fichier valide sélectionné pour le commit."
        self._run_precommit_cleanup(git_root, safe_files or None)
        if safe_files:
            self._run(["git", "-c", "safe.directory=*", "reset", "-q"], cwd=git_root, env=env, capture_output=True, timeout=15, check=False)
            add_cmd: List[str] = ["git", "-c", "safe.directory=*", "add", "-A", "--", *safe_files]
            commit_cmd: List[str] = ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg, "--only", "--", *safe_files]
        else:
            add_cmd = ["git", "-c", "safe.directory=*", "add", "-A"]
            commit_cmd = ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg]
        add_proc = self._run(add_cmd, cwd=git_root, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20, check=False)
        if add_proc.returncode != 0:
            return False, (add_proc.stderr or add_proc.stdout or "Échec de git add.").strip()
        proc = self._run(commit_cmd, cwd=git_root, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=25, check=False)
        out: str = (proc.stdout or proc.stderr or "").strip()
        return (True, out) if proc.returncode == 0 else (False, out or "Échec de git commit.")

    def resolve_ci_url(self, remote: str = "origin") -> str:
        """Déduit l'URL GitHub Actions depuis le remote Git configuré (vide si non GitHub)."""
        git_root: Optional[str] = self._resolve_root()
        clean_remote: str = (remote or "origin").strip() or "origin"
        if not git_root or not re.match(r"^[A-Za-z0-9._-]+$", clean_remote):
            return ""
        proc = self._run(["git", "-c", "safe.directory=*", "remote", "get-url", clean_remote], cwd=git_root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=10, check=False)
        raw_url: str = (proc.stdout or "").strip() if proc.returncode == 0 else ""
        m = re.search(r"github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$", raw_url, re.IGNORECASE)
        return f"https://github.com/{m.group(1)}/actions" if m else ""

    def _execute_push(self, git_root: str, env: Dict[str, str], remote: str, branch: str) -> Tuple[bool, str]:
        """Pousse la branche courante vers le dépôt distant validé."""
        clean_remote: str = (remote or "origin").strip() or "origin"
        clean_branch: str = (branch or "").strip()
        ref_re = re.compile(r"^[A-Za-z0-9._/-]+$")
        if (not ref_re.match(clean_remote) or clean_remote.startswith("-")) or (clean_branch and (not ref_re.match(clean_branch) or clean_branch.startswith("-"))):
            return False, "Paramètres remote ou branch invalides."
        target_ref: str = clean_branch or "HEAD"
        if os.name == "nt" and not env.get("HOME") and env.get("USERPROFILE"):
            env["HOME"] = env["USERPROFILE"]
        p_pu = self._run(["git", "-c", "safe.directory=*", "push", "-u", clean_remote, target_ref], cwd=git_root, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=55, check=False)
        out_p: str = ((p_pu.stderr or "") + "\n" + (p_pu.stdout or "")).strip()
        return (True, out_p or f"Push effectué vers {clean_remote}/{target_ref}.") if p_pu.returncode == 0 else (False, self.format_push_error(out_p))

    def commit_and_push(self, action: str, message: str = "", files: Optional[List[str]] = None, remote: str = "origin", branch: str = "") -> Tuple[bool, str]:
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
