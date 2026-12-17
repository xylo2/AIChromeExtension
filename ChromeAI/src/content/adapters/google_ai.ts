// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "./site_adapter";

/** Adaptateur DOM dédié à Google AI Mode / Search. */
export class GoogleAiAdapter implements SiteAdapter {
  readonly id = "google_ai" as const;
  readonly maxContextTokens = 1000000;
  readonly safeChunkTokenLimit = 180000;

  readonly turnSelector = [
    ".mZJni",
    ".pWvJNd",
    '[data-scope-id="turn"]',
    "[data-aim-turn]",
    "[data-turn-id]",
    "message-content",
    "model-response",
    "user-query",
  ].join(", ");

  readonly historyTurnSelector = [
    "user-query",
    "model-response",
    '[data-scope-id="turn"]',
    "[data-aim-turn]",
    "[data-turn-id]",
    ".mZJni",
  ].join(", ");

  readonly codeBlockWrapperSelector = [
    ".aiModeUiCodeBlock__Container",
    ".BpxUDf",
  ].join(", ");

  readonly inputSelectors = [
    'rich-textarea div[contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"][role="combobox"]',
    'div[contenteditable="true"]',
    "textarea",
  ];

  readonly stopButtonSelector = [
    'button[aria-label*="Arrêter" i]',
    'button[aria-label*="Stop" i]',
    'button[aria-label*="Cancel" i]',
    'button[title*="Arrêter" i]',
    'button[title*="Stop" i]',
    '[data-testid*="stop" i]',
    ".stop-generating",
  ].join(", ");

  readonly attachmentChipSelector = [
    "[data-file-name]",
    "[data-testid*='file']",
    "[data-testid*='attachment']",
    "[class*='file-card']",
    "[class*='attachment-card']",
    "button[aria-label*='supprimer' i]",
    "button[aria-label*='retirer' i]",
    "button[aria-label*='remove' i]",
    "button[aria-label*='delete' i]",
  ].join(", ");

  /** Construit l'URL d'une nouvelle conversation vierge Google AI Mode. */
  buildFreshChatUrl(currentHref: string): string {
    const url = new URL(currentHref);
    url.hash = "";
    const udm = url.searchParams.get("udm") || "50";
    const hl = url.searchParams.get("hl");
    url.search = `?udm=${encodeURIComponent(udm)}${hl ? `&hl=${encodeURIComponent(hl)}` : ""}`;
    return url.toString();
  }
}
