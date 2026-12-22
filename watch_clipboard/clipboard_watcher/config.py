# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Chargement typé de la configuration depuis config.ini."""

import configparser
import os
from typing import List


class WatcherConfig:
    """Charge et expose de manière typée les paramètres depuis config.ini."""

    def __init__(self, config_path: str = "config.ini") -> None:
        """Initialise la configuration par défaut puis charge le fichier INI."""
        self.config_path: str = config_path
        self._parser: configparser.ConfigParser = configparser.ConfigParser()
        self.poll_interval: float = 0.25
        self.clear_on_startup: bool = False
        self.idle_shutdown_sec: float = 1800.0
        self.auto_exit_on_browser_close: bool = False
        self.browser_close_timeout_sec: float = 0.0
        self.max_parts: int = 20
        self.encoding: str = "utf-8"
        self.temp_dir_name: str = ".watch_clipboard"
        self.strip_lang_tags: List[str] = [
            "toml",
            "text",
            "python",
            "json",
            "javascript",
            "css",
            "html",
            "ini",
        ]
        self.server_enabled: bool = True
        self.server_host: str = "127.0.0.1"
        self.server_port: int = 18765
        self.test_runner_path: str = "tools/run_tests_clip.py"
        self._load()

    def _load_watcher_section(self, p: configparser.ConfigParser) -> None:
        """Charge les paramètres de la section [watcher]."""
        self.poll_interval = p.getfloat(
            "watcher", "poll_interval", fallback=self.poll_interval
        )
        self.clear_on_startup = p.getboolean(
            "watcher", "clear_on_startup", fallback=self.clear_on_startup
        )
        raw_idle = p.getfloat(
            "watcher",
            "idle_shutdown_sec",
            fallback=self.idle_shutdown_sec,
        )
        self.idle_shutdown_sec = max(0.0, raw_idle)
        self.auto_exit_on_browser_close = p.getboolean(
            "watcher",
            "auto_exit_on_browser_close",
            fallback=self.auto_exit_on_browser_close,
        )
        raw_timeout = p.getfloat(
            "watcher",
            "browser_close_timeout_sec",
            fallback=self.browser_close_timeout_sec,
        )
        self.browser_close_timeout_sec = max(0.0, raw_timeout)

    def _load(self) -> None:
        """Lit le fichier config.ini s'il existe et met à jour les attributs."""
        if not os.path.isfile(self.config_path):
            return
        self._parser.read(self.config_path, encoding="utf-8")
        p = self._parser
        self._load_watcher_section(p)
        self.max_parts = p.getint("assembler", "max_parts", fallback=self.max_parts)
        self.encoding = p.get("assembler", "encoding", fallback=self.encoding)
        self.temp_dir_name = p.get(
            "assembler", "temp_dir_name", fallback=self.temp_dir_name
        )
        default_tags = "toml, text, python, json, javascript, css, html, ini"
        raw_tags: str = p.get("assembler", "strip_lang_tags", fallback=default_tags)
        tags: List[str] = []
        for tag in raw_tags.split(","):
            if tag.strip():
                tags.append(tag.strip())
        self.strip_lang_tags = tags
        self.server_enabled = p.getboolean(
            "server", "enabled", fallback=self.server_enabled
        )
        self.server_host = p.get("server", "host", fallback=self.server_host)
        self.server_port = p.getint("server", "port", fallback=self.server_port)
        raw_runner: str = p.get(
            "server", "test_runner_path", fallback=self.test_runner_path
        ).strip()
        if raw_runner:
            self.test_runner_path = raw_runner
