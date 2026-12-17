// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { DeepSeekAdapter } from "./deepseek";
import { GoogleAiAdapter } from "./google_ai";
import type { SiteAdapter } from "./site_adapter";

export type { SiteAdapter } from "./site_adapter";
export { DeepSeekAdapter } from "./deepseek";
export { GoogleAiAdapter } from "./google_ai";

/** Résout l'adaptateur de plateforme IA correspondant à l'hôte actif. */
export function resolveSiteAdapter(hostname?: string): SiteAdapter {
  const host = String(
    hostname ?? (typeof window !== "undefined" ? window.location?.hostname : "")
  ).toLowerCase();
  const dsRoot = ["deepseek", "com"].join(".");
  if (host === dsRoot || host.endsWith(`.${dsRoot}`)) {
    return new DeepSeekAdapter();
  }
  return new GoogleAiAdapter();
}
