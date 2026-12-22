# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Inspection statique via AST des arguments CLI d'un script de tests."""

import ast
import os
from typing import Any, Dict, List, Set

INTERNAL_TEST_FLAGS: Set[str] = {
    "--no-clipboard",
    "--report-file",
    "--coverage-file",
    "--failed-tests",
    "-h",
    "--help",
}


def _eval_ast_literal(node: ast.AST, fallback: Any = "") -> Any:
    """Évalue un nœud littéral AST simple (chaîne, booléen, entier, None)."""
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name) and node.id in ("None", "True", "False"):
        return {"None": None, "True": True, "False": False}[node.id]
    return fallback


def _extract_argparse_option(call: ast.Call, seen_flags: Set[str]) -> Dict[str, Any]:
    """Extrait les métadonnées d'un appel parser.add_argument(...)."""
    flags: List[str] = [
        arg.value
        for arg in call.args
        if isinstance(arg, ast.Constant)
        and isinstance(arg.value, str)
        and arg.value.startswith("-")
    ]
    if not flags:
        return {}
    primary_flag: str = next((f for f in flags if f.startswith("--")), flags[0])
    if primary_flag in INTERNAL_TEST_FLAGS or primary_flag in seen_flags:
        return {}
    kw_map: Dict[str, ast.AST] = {kw.arg: kw.value for kw in call.keywords if kw.arg}
    action: str = str(_eval_ast_literal(kw_map.get("action", ast.Constant("")), ""))
    help_txt: str = str(_eval_ast_literal(kw_map.get("help", ast.Constant("")), ""))
    default_val: Any = _eval_ast_literal(
        kw_map.get("default", ast.Constant(None)), None
    )
    is_bool: bool = action in ("store_true", "store_false")
    seen_flags.add(primary_flag)
    return {
        "flag": primary_flag,
        "kind": "bool" if is_bool else "text",
        "default": (action == "store_false")
        if is_bool
        else ("" if default_val is None else str(default_val)),
        "help": help_txt,
    }


def _scan_sys_argv_nodes(
    tree: ast.AST, seen_flags: Set[str], results: List[Dict[str, Any]]
) -> None:
    """Détecte les comparaisons directes sur sys.argv (ex. '--verbose' in sys.argv)."""
    for node in ast.walk(tree):
        if not isinstance(node, ast.Compare):
            continue
        items: List[ast.AST] = [node.left, *node.comparators]
        has_argv: bool = any(
            isinstance(it, ast.Attribute)
            and isinstance(it.value, ast.Name)
            and it.value.id == "sys"
            and it.attr == "argv"
            for it in items
        )
        if not has_argv:
            continue
        for it in items:
            if (
                isinstance(it, ast.Constant)
                and isinstance(it.value, str)
                and it.value.startswith("--")
            ):
                flag: str = it.value.split("=")[0].strip()
                if flag and flag not in INTERNAL_TEST_FLAGS and flag not in seen_flags:
                    seen_flags.add(flag)
                    results.append(
                        {"flag": flag, "kind": "bool", "default": False, "help": ""}
                    )


def inspect_test_runner_args(script_path: str) -> List[Dict[str, Any]]:
    """Inspecte un script Python via AST pour lister ses options CLI configurables."""
    if not script_path or not os.path.isfile(script_path):
        return []
    try:
        with open(script_path, "r", encoding="utf-8", errors="replace") as f_in:
            source: str = f_in.read()
        tree: ast.AST = ast.parse(source, filename=script_path)
    except (OSError, SyntaxError):
        return []
    results: List[Dict[str, Any]] = []
    seen_flags: Set[str] = set()
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "add_argument"
        ):
            opt = _extract_argparse_option(node, seen_flags)
            if opt:
                results.append(opt)
    _scan_sys_argv_nodes(tree, seen_flags, results)
    return results
