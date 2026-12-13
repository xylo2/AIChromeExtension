# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Inspection statique via AST des arguments CLI d'un script Python."""

import ast
import importlib.util
import os
from typing import Any, Dict, List, Set, Tuple

HELP_FLAGS: Set[str] = {"-h", "--help"}
BOOL_ACTIONS: Set[str] = {"store_true", "store_false", "count"}
MANAGED_DEFAULTS: Dict[str, Any] = {
    "--no-clipboard": True,
    "--report-file": "<auto>",
    "--coverage-file": "<auto>",
    "--failed-tests": "",
}
_ARGS_AST_CACHE: Dict[Tuple[str, float], List[Dict[str, Any]]] = {}


def _extract_const_str(node: ast.AST) -> str:
    """Retourne la chaîne littérale d'un nœud AST ou vide."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value.strip()
    return ""


def _parse_add_argument_call(call: ast.Call) -> Dict[str, Any]:
    """Convertit un appel AST add_argument en descripteur d'option."""
    flags: List[str] = []
    for arg in call.args:
        val: str = _extract_const_str(arg)
        if val:
            flags.append(val)
    if not flags:
        return {}
    primary_flag: str = flags[0]
    for flag in flags:
        if flag.startswith("--"):
            primary_flag = flag
            break
    for flag in flags:
        if flag in HELP_FLAGS:
            return {}
    kw_map: Dict[str, ast.AST] = {}
    for kw in call.keywords:
        if kw.arg:
            kw_map[kw.arg] = kw.value
    action_val: str = (
        _extract_const_str(kw_map["action"]) if "action" in kw_map else ""
    )
    is_bool: bool = action_val in BOOL_ACTIONS
    help_txt: str = (
        _extract_const_str(kw_map["help"]) if "help" in kw_map else ""
    )
    default_val: Any = False if is_bool else ""
    if "default" in kw_map and isinstance(kw_map["default"], ast.Constant):
        raw_def = kw_map["default"].value
        if isinstance(raw_def, (bool, str, int, float)):
            default_val = bool(raw_def) if is_bool else str(raw_def)
    if action_val == "store_false" and "default" not in kw_map:
        default_val = True
    if primary_flag in MANAGED_DEFAULTS:
        default_val = MANAGED_DEFAULTS[primary_flag]
    is_positional: bool = not primary_flag.startswith("-")
    return {
        "name": primary_flag.lstrip("-").replace("-", "_"),
        "flag": "" if is_positional else primary_flag,
        "flags": flags,
        "kind": "bool" if is_bool else "value",
        "positional": is_positional,
        "default": default_val,
        "help": help_txt,
    }
def _collect_sys_argv_flags(tree: ast.AST) -> List[Dict[str, Any]]:
    """Détecte les drapeaux testés directement via sys.argv."""
    found: List[Dict[str, Any]] = []
    seen: Set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Compare):
            continue
        left_flag: str = _extract_const_str(node.left)
        if not left_flag.startswith("-") or left_flag in HELP_FLAGS:
            continue
        has_in_op: bool = False
        for op in node.ops:
            if isinstance(op, (ast.In, ast.NotIn)):
                has_in_op = True
                break
        if not has_in_op or left_flag in seen:
            continue
        for comp in node.comparators:
            comp_txt: str = ast.unparse(comp) if hasattr(ast, "unparse") else ""
            if "argv" in comp_txt:
                seen.add(left_flag)
                found.append({
                    "name": left_flag.lstrip("-").replace("-", "_"),
                    "flag": left_flag,
                    "flags": [left_flag],
                    "kind": "bool",
                    "positional": False,
                    "default": bool(MANAGED_DEFAULTS.get(left_flag, False)),
                    "help": "",
                })
                break
    return found


def _collect_options_from_tree(
    tree: ast.AST, options: List[Dict[str, Any]], seen_names: Set[str]
) -> None:
    """Extrait et fusionne les options argparse et sys.argv."""
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        func_name: str = (
            func.attr
            if isinstance(func, ast.Attribute)
            else (func.id if isinstance(func, ast.Name) else "")
        )
        if func_name != "add_argument":
            continue
        parsed_opt: Dict[str, Any] = _parse_add_argument_call(node)
        if parsed_opt and parsed_opt["name"] not in seen_names:
            seen_names.add(parsed_opt["name"])
            options.append(parsed_opt)
    for argv_opt in _collect_sys_argv_flags(tree):
        if argv_opt["name"] not in seen_names:
            seen_names.add(argv_opt["name"])
            options.append(argv_opt)
def _delegates_to_tests_runner(tree: ast.AST) -> bool:
    """Indique si le script importe run_cli ou tests_runner."""
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.ImportFrom)
            and node.module
            and node.module.startswith("tests_runner")
        ):
            return True
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.startswith("tests_runner"):
                    return True
    return False


def _resolve_tests_runner_files(script_path: str) -> List[str]:
    """Localise les fichiers .py du package tests_runner."""
    pkg_dirs: List[str] = []
    try:
        spec = importlib.util.find_spec("tests_runner")
        if spec and spec.submodule_search_locations:
            for loc in spec.submodule_search_locations:
                pkg_dirs.append(str(loc))
    except Exception:
        pass
    curr: str = os.path.dirname(os.path.abspath(script_path))
    for _ in range(4):
        sibling_pkg: str = os.path.join(
            curr, "TestsRunner", "src", "tests_runner"
        )
        if os.path.isdir(sibling_pkg):
            pkg_dirs.append(sibling_pkg)
        parent: str = os.path.dirname(curr)
        if parent == curr:
            break
        curr = parent
    py_files: List[str] = []
    seen: Set[str] = set()
    for p_dir in pkg_dirs:
        if not os.path.isdir(p_dir):
            continue
        for fname in sorted(os.listdir(p_dir)):
            if fname.endswith(".py"):
                full_p: str = os.path.realpath(os.path.join(p_dir, fname))
                if full_p not in seen:
                    seen.add(full_p)
                    py_files.append(full_p)
    return py_files


def inspect_python_script_args(script_path: str) -> List[Dict[str, Any]]:
    """Analyse un script Python via AST avec cache (chemin, mtime)."""
    if not script_path or not os.path.isfile(script_path):
        return []
    real_p: str = os.path.realpath(script_path)
    try:
        mtime: float = os.path.getmtime(real_p)
    except OSError:
        mtime = 0.0
    cached = _ARGS_AST_CACHE.get((real_p, mtime))
    if cached is not None:
        copied: List[Dict[str, Any]] = []
        for item in cached:
            copied.append(dict(item))
        return copied
    try:
        with open(real_p, "r", encoding="utf-8", errors="replace") as f_src:
            source: str = f_src.read()
        tree: ast.AST = ast.parse(source, filename=real_p)
    except (OSError, SyntaxError):
        return []
    options: List[Dict[str, Any]] = []
    seen_names: Set[str] = set()
    _collect_options_from_tree(tree, options, seen_names)
    if _delegates_to_tests_runner(tree):
        for pkg_file in _resolve_tests_runner_files(real_p):
            try:
                with open(
                    pkg_file, "r", encoding="utf-8", errors="replace"
                ) as f_pkg:
                    pkg_tree: ast.AST = ast.parse(
                        f_pkg.read(), filename=pkg_file
                    )
                _collect_options_from_tree(pkg_tree, options, seen_names)
            except (OSError, SyntaxError):
                continue
    saved: List[Dict[str, Any]] = []
    for item in options:
        saved.append(dict(item))
    _ARGS_AST_CACHE[(real_p, mtime)] = saved
    return options
