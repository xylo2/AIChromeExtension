# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Sauvegarde des fragments .partN, validation d'en-têtes et assemblage multi-parties.

"""Module part_assembler.py."""
from datetime import datetime
import os
import re
from typing import Any, List, Optional, Tuple
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.syntax_checker import SyntaxChecker

MALFORMED_HEADER_RE = re.compile(r"^[ \t]*(?:(?:#|//)\s*)?={2,}\s*(?:FILE(?:_PART)?|DELETE_FILE)\b.*$", re.MULTILINE)
VALID_HEADER_LINE_RE = re.compile(r"^(?:(?:#|//)\s*)?=== (FILE|FILE_PART|DELETE_FILE):\s*(.+?)\s*===$")
PART_SPEC_RE = re.compile(r"^\d+\s*(?:/\s*\d+)?$")
END_FILE_LINE_RE = re.compile(r"(?m)^[ \t]*(?:(?:#|//)\s*)?=== END_FILE ===[ \t]*$")

def sanitize_chrome_manifest_wildcards(raw_text: str) -> str:
    """Restaure les motifs wildcard ChromeAI altérés par le filtre navigateur."""
    if '"content_scripts"' not in raw_text:
        return raw_text
    scheme: str = "*://"
    g_com: str = ".".join(("google", "com"))
    g_fr: str = ".".join(("google", "fr"))
    ds_root: str = ".".join(("deepseek", "com"))
    patterns: List[str] = [
        f'"{scheme}*.{g_com}/*"',
        f'"{scheme}*.{g_fr}/*"',
        f'"{scheme}{ds_root}/*"',
        f'"{scheme}*.{ds_root}/*"',
    ]
    cleaned: str = re.sub(
        r'"matches"\s*:\s*\[[^\]]*\]',
        f'"matches": ["*://*.google.com/*", "*://*.google.fr/*", "*://deepseek.com/*", "*://*.deepseek.com/*"]',
        raw_text,
    )
    return cleaned.replace(f"{scheme}https://", scheme)

def clean_block_lines(raw_block: str, strip_lang_tags: List[str]) -> str:
    """Retire les marqueurs de fin, les clôtures Markdown et les espaces superflus."""
    truncated: str = next(iter(END_FILE_LINE_RE.split(raw_block, maxsplit=1)), "")
    lines: List[str] = truncated.strip("\n").splitlines()
    fence: str = chr(96) * 3
    if next(iter(lines), "").lstrip().startswith(fence):
        lines = lines[1:]
        if lines and next(iter(lines), "").strip() in strip_lang_tags:
            lines = lines[1:]
    if lines and lines[-1].strip().startswith(fence):
        lines = lines[:-1]
    body: str = "\n".join(ln.rstrip() for ln in lines).rstrip()
    return sanitize_chrome_manifest_wildcards(body)
def find_broken_headers(clean_raw: str) -> List[str]:
    """Détecte les lignes d'en-tête FILE / FILE_PART / DELETE_FILE malformées."""
    broken: List[str] = []
    for match in MALFORMED_HEADER_RE.finditer(clean_raw):
        line: str = match.group(0).strip()
        m_ok = VALID_HEADER_LINE_RE.match(line)
        if not m_ok:
            broken.append(line)
            continue
        kind, payload = m_ok.group(1), m_ok.group(2).strip()
        if kind in ("FILE", "DELETE_FILE") and "|" in payload:
            broken.append(line)
        elif kind == "FILE_PART":
            if "|" not in payload:
                broken.append(line)
                continue
            rel_p, spec = [x.strip() for x in payload.split("|", 1)]
            if not rel_p or not PART_SPEC_RE.match(spec):
                broken.append(line)
    return broken

def parse_part_info(part_info: str) -> Tuple[int, Optional[int]]:
    """Extrait l'indice de partie et le total éventuel depuis 'k/N' ou 'k'."""
    if "/" in part_info:
        num_str, tot_str = [x.strip() for x in part_info.split("/", 1)]
        return int(num_str), int(tot_str)
    return int(part_info), None

def cleanup_excess_parts(temp_base_path: str, start: int, end: int) -> None:
    """Supprime les anciens fragments résiduels et leur métadonnée de découpage."""
    for n in range(start, end + 1):
        p_path: str = f"{temp_base_path}.part{n}"
        if os.path.exists(p_path):
            os.remove(p_path)
    if start <= 1:
        meta_path: str = f"{temp_base_path}.meta"
        if os.path.exists(meta_path):
            os.remove(meta_path)

def purge_file_cache(assembler: Any, rel_display: str) -> None:
    """Supprime tous les fragments et métadonnées d'un fichier dans .watch_clipboard."""
    try:
        cleanup_excess_parts(assembler.resolve_temp_path(rel_display), 1, assembler.config.max_parts)
    except (ValueError, OSError):
        pass
def push_history_event(assembler: Any, event_text: str) -> None:
    """Conserve le dernier statut des 10 derniers fichiers et mémorise son heure HH:MM:SS."""
    clean_ev: str = event_text.strip()
    assembler.last_event = clean_ev
    subject: str = assembler._extract_event_subject(clean_ev)
    assembler.recent_events = [ev for ev in assembler.recent_events if assembler._extract_event_subject(ev) != subject][-9:] + [clean_ev]
    if hasattr(assembler, "event_timestamps") and isinstance(assembler.event_timestamps, dict):
        assembler.event_timestamps[subject] = datetime.now().strftime("%H:%M:%S")
        active_subs = {assembler._extract_event_subject(ev) for ev in assembler.recent_events}
        for stale in [k for k in assembler.event_timestamps if k not in active_subs]:
            del assembler.event_timestamps[stale]

def finalize_batch_events(assembler: Any, updated: int, blocked_event: Optional[str], invalid_headers: List[str], touched: set[str]) -> None:
    """Met à jour last_path_error et le compteur d'événements après un lot traité."""
    assembler.last_path_error = {"headers": invalid_headers, "allowed_projects": list_workspace_projects(assembler.base_dir), "message": blocked_event or ""} if invalid_headers else (None if updated > 0 else assembler.last_path_error)
    if blocked_event is not None:
        push_history_event(assembler, blocked_event)
    elif len(touched) > 1 and assembler.last_event:
        assembler.last_event = f"{assembler.last_event} (+{len(touched) - 1})"

def reset_assembler_event(assembler: Any, subject: str, ignore: bool = False) -> None:
    """Purge le cache, l'historique et les erreurs associés à subject (et l'ignore si demandé)."""
    clean_sub: str = assembler._extract_event_subject(subject)
    if not clean_sub:
        return
    if ignore:
        assembler.ignored_headers.add(clean_sub.replace("\\", "/").lower())
    purge_file_cache(assembler, clean_sub)
    if hasattr(assembler, "protection") and hasattr(assembler.protection, "locks"):
        assembler.protection.locks.clear_staged(clean_sub)
    assembler.recent_events = [ev for ev in assembler.recent_events if assembler._extract_event_subject(ev) != clean_sub]
    if hasattr(assembler, "event_timestamps") and isinstance(assembler.event_timestamps, dict):
        assembler.event_timestamps.pop(clean_sub, None)
    if assembler.last_syntax_error and assembler.last_syntax_error.get("file") == clean_sub:
        assembler.last_syntax_error = None
    if assembler.last_path_error and isinstance(assembler.last_path_error.get("headers"), list):
        rem_hdrs = [h for h in assembler.last_path_error["headers"] if str(h).split("|", 1)[0].strip() != clean_sub]
        assembler.last_path_error = {**assembler.last_path_error, "headers": rem_hdrs} if rem_hdrs else None
    if getattr(assembler, "last_header_error", None) is not None:
        assembler.last_header_error = None
    assembler.last_event = assembler.recent_events[-1] if assembler.recent_events else None
def _should_purge_previous_parts(old_sig: Optional[str], new_sig: str) -> bool:
    """Détermine s'il faut purger les fragments existants uniquement en cas de baisse de N."""
    if old_sig is None or old_sig == new_sig:
        return False
    return int(new_sig) < int(old_sig) if (old_sig.isdigit() and new_sig.isdigit()) else True

def _sync_batch_total(temp_base_path: str, total_parts: Optional[int], max_parts: int) -> None:
    """Met à jour .meta en conservant les .partK existants sauf si new_N < old_N."""
    meta_path, new_sig, old_sig = f"{temp_base_path}.meta", str(total_parts) if total_parts else "", None
    if os.path.isfile(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8", errors="replace") as mf:
                old_sig = mf.read().strip()
        except OSError:
            old_sig = None
    if _should_purge_previous_parts(old_sig, new_sig):
        cleanup_excess_parts(temp_base_path, 1, max_parts)
    if new_sig:
        with open(meta_path, "w", encoding="utf-8", newline="\n") as mf:
            mf.write(new_sig + "\n")
    elif os.path.exists(meta_path):
        os.remove(meta_path)

def assemble_partial_file(assembler: Any, header: str, clean_code: str) -> None:
    """Enregistre un fragment dans le cache miroir et tente l'assemblage complet."""
    rel_path, part_info = [x.strip() for x in header.split("|", 1)]
    target_path, temp_base_path = assembler.resolve_target_path(rel_path), assembler.resolve_temp_path(rel_path)
    part_num, total_parts = parse_part_info(part_info)
    if part_num < 1 or part_num > assembler.config.max_parts:
        raise ValueError(f"Numéro de partie hors limites ({part_num}) pour '{rel_path}'")
    stray_part: str = f"{target_path}.part{part_num}"
    if os.path.isfile(stray_part):
        os.remove(stray_part)
    os.makedirs(os.path.dirname(temp_base_path) or ".", exist_ok=True)
    _sync_batch_total(temp_base_path, total_parts, assembler.config.max_parts)
    with open(f"{temp_base_path}.part{part_num}", "w", encoding=assembler.config.encoding, newline="\n") as pf:
        pf.write(clean_code + "\n")
    if total_parts:
        cleanup_excess_parts(temp_base_path, total_parts + 1, assembler.config.max_parts)
    try_assemble_parts(assembler, target_path, temp_base_path, part_num, total_parts)

def try_assemble_parts(assembler: Any, target_path: str, temp_base_path: str, part_num: int, total_parts: Optional[int]) -> None:
    """Vérifie la présence de tous les fragments et déclenche l'écriture sécurisée."""
    max_check, assembled, missing = total_parts if total_parts else assembler.config.max_parts, [], []
    for n in range(1, max_check + 1):
        p_path: str = f"{temp_base_path}.part{n}"
        if os.path.exists(p_path):
            try:
                with open(p_path, "r", encoding=assembler.config.encoding, errors="replace") as rf:
                    assembled.append(rf.read().rstrip())
            except OSError:
                if total_parts:
                    missing.append(n)
                else:
                    break
        elif total_parts:
            missing.append(n)
        else:
            break
    if total_parts and not missing:
        assembler._write_validated_content(target_path, "\n".join(assembled).rstrip(), "COMPLET", f"partie {part_num}/{total_parts} reçue -> {total_parts}/{total_parts}")
    elif total_parts and missing:
        assembler._record_event("ATTENTE", target_path, f"{part_num}/{total_parts}, manque {missing}")
        SyntaxChecker._safe_print(f"[ATTENTE] {target_path} (partie {part_num}/{total_parts} sauvée, manque : {missing})")
    elif assembled:
        assembler._write_validated_content(target_path, "\n".join(assembled).rstrip(), "OK", f"partie {part_num}")
