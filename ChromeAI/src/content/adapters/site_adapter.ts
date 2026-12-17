// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Contrat d'abstraction DOM isolant les spécificités de chaque plateforme IA. */
export interface SiteAdapter {
  readonly id: "google_ai" | "deepseek";
  readonly maxContextTokens: number;
  readonly safeChunkTokenLimit: number;
  readonly turnSelector: string;
  readonly historyTurnSelector: string;
  readonly codeBlockWrapperSelector: string;
  readonly inputSelectors: string[];
  readonly stopButtonSelector: string;
  readonly attachmentChipSelector: string;

  /** Construit l'URL d'une nouvelle conversation vierge pour cette plateforme. */
  buildFreshChatUrl(currentHref: string): string;
}
