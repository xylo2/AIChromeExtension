// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "./site_adapter";

/** Adaptateur DOM dédié à DeepSeek Chat (plafond 128k tokens). */
export class DeepSeekAdapter implements SiteAdapter {
  readonly id = "deepseek" as const;
  readonly maxContextTokens = 128000;
  readonly safeChunkTokenLimit = 22000;

  readonly turnSelector = [
    ".ds-markdown",
    ".ds-message",
  ].join(", ");

  readonly historyTurnSelector = [
    ".ds-message",
    ".ds-markdown",
  ].join(", ");

  readonly codeBlockWrapperSelector = [
    ".md-code-block",
    ".ds-markdown-code-block",
  ].join(", ");

  readonly inputSelectors = [
    "textarea#chat-input",
    "textarea.ds-scroll-area",
    "textarea",
  ];

  readonly stopButtonSelector = [
    'button[aria-label*="Arrêter" i]',
    'button[aria-label*="Stop" i]',
    '.ds-icon-button[aria-label*="Stop" i]',
    '.ds-icon-button[aria-label*="Arrêter" i]',
    ".ds-icon-button--stop",
  ].join(", ");

  readonly attachmentChipSelector = [
    ".ds-file-card",
    "[data-file-name]",
    "[data-testid*='file']",
    "[data-testid*='attachment']",
    "[class*='file-card']",
    "[class*='attachment-card']",
  ].join(", ");

  /** Construit l'URL d'une nouvelle conversation vierge DeepSeek. */
  buildFreshChatUrl(currentHref: string): string {
    const url = new URL(currentHref);
    url.hash = "";
    url.pathname = "/";
    url.search = "";
    return url.toString();
  }
}
