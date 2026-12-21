// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { AssistantBlockGrouper } from "./block_grouper";
import { AssistantQuickBar } from "./quick_bar";

/** Vérifie si l'hôte actif correspond à Google AI, DeepSeek ou au banc de test. */
function isSupportedHost(): boolean {
  const host = String(window.location?.hostname || "").toLowerCase();
  if (!host || host === "localhost" || host === "127.0.0.1") {
    return true;
  }
  const allowed = [
    ["google", "com"].join("."),
    ["google", "fr"].join("."),
    ["deepseek", "com"].join("."),
  ];
  return allowed.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Indique si un nœud ou son parent appartient à l'UI de l'extension. */
function isOwnNode(node: Node | null): boolean {
  const el = (node?.nodeType === 1 ? node : node?.parentElement) as Element | null;
  if (!el) return false;
  const cls = String(el.className || "");
  return cls.includes("gmc-")
    || el.getAttribute?.("data-gmc-merged") === "true"
    || Boolean(el.closest?.("[class*='gmc-'], [data-gmc-merged='true']"));
}

/** Indique si une mutation DOM provient uniquement de l'UI de l'extension. */
function isInternalMutation(records?: MutationRecord[]): boolean {
  if (!Array.isArray(records) || records.length === 0) {
    return false;
  }
  return records.every((rec) => {
    const nodes = [
      ...Array.from(rec.addedNodes || []),
      ...Array.from(rec.removedNodes || []),
    ];
    if (nodes.length > 0) {
      return nodes.every(isOwnNode);
    }
    return isOwnNode(rec.target);
  });
}

/** Retourne l'identifiant du runtime Chrome s'il est disponible. */
function readRuntimeId(): string {
  try {
    return typeof chrome !== "undefined" && chrome.runtime?.id
      ? String(chrome.runtime.id)
      : "";
  } catch {
    return "";
  }
}
(() => {
  if (!isSupportedHost()) {
    return;
  }
  const win = window as unknown as {
    __gmcAssistantStop?: (() => void) | null;
    __gmcAssistantObserver?: MutationObserver;
  };
  if (typeof win.__gmcAssistantStop === "function") {
    try {
      win.__gmcAssistantStop();
    } catch {}
  }

  const initialRuntimeId = readRuntimeId();
  const quickBar = new AssistantQuickBar();
  const requestFix = (promptText: string) => {
    if (quickBar.chat.insertPrompt(promptText, true)) {
      quickBar.budget.recordPayload(promptText);
      quickBar.composer.syncTokenPillDisplay();
    }
  };
  const grouper = new AssistantBlockGrouper(quickBar.budget, requestFix);
  let enabled = true;
  let disposed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    observer?.disconnect();
    try {
      chrome.storage?.onChanged?.removeListener?.(onStorageChanged);
    } catch {}
    grouper.restoreAll();
    quickBar.unmount();
    if (win.__gmcAssistantStop === dispose) {
      win.__gmcAssistantStop = null;
    }
  };

  const run = (forceSettle = false) => {
    if (disposed || !enabled) return;
    if (initialRuntimeId && !readRuntimeId()) {
      dispose();
      return;
    }
    grouper.scan(forceSettle);
    quickBar.mount();
  };

  const syncState = (nextEnabled: boolean, forceSettle = false) => {
    if (disposed || (enabled === nextEnabled && !forceSettle)) return;
    enabled = nextEnabled;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (enabled) {
      quickBar.enable();
      grouper.scan(forceSettle);
    } else {
      grouper.restoreAll();
      quickBar.unmount();
    }
  };

  const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>) => {
    if (!disposed && changes?.gmcAssistantEnabled) {
      syncState(changes.gmcAssistantEnabled.newValue !== false, true);
    }
  };

  win.__gmcAssistantStop = dispose;
  run(false);
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (r) => {
    syncState(r?.gmcAssistantEnabled !== false, false);
  });
  chrome.storage?.onChanged?.addListener(onStorageChanged);

  observer = new MutationObserver((records) => {
    if (disposed || !enabled || isInternalMutation(records)) return;
    if (!debounceTimer) run(false);
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      run(false);
    }, 100);
  });
  win.__gmcAssistantObserver = observer;
  observer.observe(document.body, { childList: true, subtree: true });
})();
