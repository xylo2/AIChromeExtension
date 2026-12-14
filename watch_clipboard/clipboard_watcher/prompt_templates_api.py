# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Découverte et lecture sécurisée des modèles de prompts et consignes (.md / .txt).

"""Module prompt_templates_api.py."""
import os
from typing import Any, Callable, Dict, List, Optional, Tuple

ALLOWED_PROMPT_EXTS: Tuple[str, ...] = (".md", ".txt")


def _iter_child_prompt_dirs(parent_dir: str) -> List[str]:
    """Liste les chemins <parent>/<sous_dossier>/ChromeAI/prompts existants."""
    found: List[str] = []
    if not parent_dir or not os.path.isdir(parent_dir):
        return found
    try:
        entries = sorted(os.listdir(parent_dir), key=str.lower)
    except OSError:
        return found
    for name in entries:
        cand: str = os.path.join(parent_dir, name, "ChromeAI", "prompts")
        if os.path.isdir(cand):
            found.append(cand)
    return found


def resolve_extension_prompts_dir(target_dir: str) -> Optional[str]:
    """Localise le dossier ChromeAI/prompts dans le workspace ou près du watcher."""
    base_real: str = os.path.realpath(target_dir)
    parent_real: str = os.path.dirname(base_real)
    watcher_dir: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    repo_dir: str = os.path.dirname(watcher_dir)
    candidates: List[str] = [
        os.path.join(base_real, "ChromeAI", "prompts"),
        *_iter_child_prompt_dirs(base_real),
        os.path.join(parent_real, "ChromeAI", "prompts"),
        os.path.join(repo_dir, "ChromeAI", "prompts"),
        *_iter_child_prompt_dirs(parent_real),
    ]
    for cand in candidates:
        if os.path.isdir(cand):
            return os.path.realpath(cand)
    return None


def _extract_title_and_body(filename: str, raw_content: str) -> Tuple[str, str]:
    """Extrait un libellé depuis '# Titre' et retourne le corps."""
    normalized: str = raw_content.replace("\r\n", "\n").replace("\r", "\n").strip()
    lines: List[str] = normalized.splitlines()
    stem: str = os.path.splitext(filename)[0]
    clean_stem: str = stem[5:] if stem.lower().startswith("auto_") else stem
    default_label: str = (
        clean_stem.replace("_", " ").replace("-", " ").strip() or filename
    )
    if lines and lines[0].startswith("# "):
        header_title: str = lines[0][2:].strip()
        body: str = "\n".join(lines[1:]).strip()
        if header_title and body:
            return header_title, body
    return default_label, normalized
def _load_single_prompt_file(
    cur_dir: str,
    fname: str,
    forced_kind: Optional[str],
    source_scope: str,
) -> Optional[Dict[str, Any]]:
    """Lit un fichier .md ou .txt et retourne son descripteur de modèle."""
    ext: str = os.path.splitext(fname)[1].lower()
    full_p: str = os.path.realpath(os.path.join(cur_dir, fname))
    if ext not in ALLOWED_PROMPT_EXTS or not os.path.isfile(full_p):
        return None
    try:
        with open(full_p, "r", encoding="utf-8", errors="replace") as f_in:
            raw_txt: str = f_in.read()
    except OSError:
        return None
    label, content = _extract_title_and_body(fname, raw_txt)
    if not content:
        return None
    stem: str = os.path.splitext(fname)[0]
    kind: str = forced_kind or (
        "auto" if stem.lower().startswith("auto_") else "manual"
    )
    key: str = (
        stem[5:] if kind == "auto" and stem.lower().startswith("auto_") else stem
    )
    return {
        "id": key,
        "label": label,
        "kind": kind,
        "source": source_scope,
        "filename": fname,
        "content": content,
    }


def _scan_prompts_folder(
    folder_path: str,
    source_scope: str,
    templates: Dict[str, Dict[str, Any]],
) -> None:
    """Parcourt un dossier prompts/ (et auto/) pour charger les fichiers."""
    if not os.path.isdir(folder_path):
        return
    subdirs: List[Tuple[str, Optional[str]]] = [
        (folder_path, None),
        (os.path.join(folder_path, "auto"), "auto"),
    ]
    for cur_dir, forced_kind in subdirs:
        if not os.path.isdir(cur_dir):
            continue
        for fname in sorted(os.listdir(cur_dir), key=str.lower):
            entry = _load_single_prompt_file(
                cur_dir, fname, forced_kind, source_scope
            )
            if entry is not None:
                templates[str(entry["id"])] = entry


def load_prompt_templates(
    target_dir: str,
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> List[Dict[str, Any]]:
    """Charge et fusionne les modèles de ChromeAI/prompts et <projet>/prompts."""
    templates: Dict[str, Dict[str, Any]] = {}
    ext_dir: Optional[str] = resolve_extension_prompts_dir(target_dir)
    if ext_dir:
        _scan_prompts_folder(ext_dir, "extension", templates)
    proj_real: str = os.path.realpath(project_dir)
    proj_prompts: str = os.path.realpath(os.path.join(proj_real, "prompts"))
    if is_within_roots_fn(proj_prompts, [proj_real]) and os.path.isdir(
        proj_prompts
    ):
        if not ext_dir or os.path.normcase(proj_prompts) != os.path.normcase(
            ext_dir
        ):
            _scan_prompts_folder(proj_prompts, "project", templates)
    return list(templates.values())
