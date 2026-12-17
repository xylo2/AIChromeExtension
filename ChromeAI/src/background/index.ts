// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { WatcherBackgroundService } from "./service";
import { TabReinjector } from "./tab_reinjector";

(globalThis as Record<string, unknown>).GmcBgTabReinjector = TabReinjector;

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  new WatcherBackgroundService().start();
}
