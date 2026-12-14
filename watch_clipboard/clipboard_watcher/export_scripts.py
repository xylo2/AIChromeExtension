# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scripts Python embarqués exécutés en sous-processus pour ProjectExporter."""

PREVIEW_SCRIPT: str = "\n".join(
    [
        "import json, logging, sys",
        "from pathlib import Path",
        "from project_exporter.config import ExporterConfig",
        "from project_exporter.exporter import ProjectExporter",
        "from project_exporter.extras import collect_todo_extras",
        "from project_exporter.skeleton import collect_sibling_interface_docs",
        "logger = logging.getLogger('export')",
        "logger.addHandler(logging.NullHandler())",
        "_, cfg_s, target_s, sub_json, ext_json = sys.argv",
        "target = Path(target_s)",
        "subs, raw_ext = json.loads(sub_json), json.loads(ext_json)",
        "cfg = ExporterConfig(Path(cfg_s), logger)",
        "res = {}",
        "for m in ('code', 'skeleton', 'tests', 'full'):",
        "    exp = ProjectExporter(",
        "        target, cfg, target / '_prev.tmp', Path(sys.executable),",
        "        logger, export_mode=m, include_subpaths=subs,",
        "        include_extras=raw_ext,",
        "    )",
        "    entries, _ = exp._collect_project_entries()",
        "    entries.extend(",
        "        collect_todo_extras(",
        "            target, exp.include_extras, lambda r: r, exp._read_raw",
        "        )",
        "    )",
        "    entries.extend(",
        "        collect_sibling_interface_docs(",
        "            target, cfg.excluded_dirs, lambda r: r, exp._read_raw,",
        "            allowed_ids=exp.include_extras,",
        "        )",
        "    )",
        "    toks = sum(ProjectExporter.estimate_tokens(b) for _, b, _ in entries)",
        "    res[m] = {'files': len(entries), 'tokens': toks}",
        "print(json.dumps(res))",
    ]
)

RUN_SCRIPT: str = (
    "import json, logging, sys; from pathlib import Path; "
    "from project_exporter.config import ExporterConfig; "
    "from project_exporter.exporter import ProjectExporter; "
    "logger = logging.getLogger('export'); "
    "logger.addHandler(logging.NullHandler()); "
    "_, cfg_s, target_s, out_s, proj_label, p_prefix, exp_mode, sub_json, ext_json = "
    "sys.argv; "
    "target, out_dir = Path(target_s), Path(out_s); "
    "cfg = ExporterConfig(Path(cfg_s), logger); "
    "base_fname = cfg.build_output_filename(proj_label); "
    "fname = base_fname if exp_mode == 'full' else "
    "base_fname.replace('_export.txt', f'_{exp_mode}_export.txt'); "
    "out_file = out_dir / fname; "
    "cnt = ProjectExporter("
    "target, cfg, out_file, Path(sys.executable), logger, export_mode=exp_mode, "
    "include_subpaths=json.loads(sub_json), path_prefix=p_prefix, "
    "include_extras=json.loads(ext_json)"
    ").export(); "
    "print(f'{fname}|{cnt}')"
)
