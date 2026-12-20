# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scripts Python embarqués exécutés en sous-processus pour ProjectExporter."""

PREVIEW_SCRIPT: str = "\n".join(
    [
        "import json, logging, sys",
        "from pathlib import Path",
        "from project_exporter.config import ExporterConfig",
        "from project_exporter.exporter import ProjectExporter",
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
        "    files, _ = exp.walker.collect_files()",
        "    entries = []",
        "    for fp in files:",
        "        body, ln_cnt = exp._read_entry_lines(fp)",
        "        entries.append((fp.name, body, ln_cnt))",
        "    entries.extend(exp._collect_supplemental_entries())",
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
