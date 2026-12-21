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

/** Indique si une mutation DOM provient uniquement de l'UI de l'extension. */
function isInternalMutation(records?: MutationRecord[]): boolean {
  if (!Array.isArray(records) || records.length === 0) {
    return false;
  }
  const isOwn = (n: Node | null): boolean => {
    const el = n as Element | null;
    if (!el || el.nodeType !== 1) {
      return false;
    }
    const cls = String(el.className || "");
    return cls.includes("gmc-") || Boolean(el.closest?.("[class*='gmc-']"));
  };

  return records.every((rec) => {
    const nodes = [
      ...Array.from(rec.addedNodes || []),
      ...Array.from(rec.removedNodes || []),
    ];
    return nodes.length > 0 && nodes.every(isOwn);
  });
}

(() => {
  if (!isSupportedHost()) {
    return;
  }
  const win = window as unknown as {
    __gmcAssistantInit?: boolean;
    __gmcAssistantObserver?: MutationObserver;
  };
  if (win.__gmcAssistantInit) {
    return;
  }
  win.__gmcAssistantInit = true;

  const quickBar = new AssistantQuickBar();
  const grouper = new AssistantBlockGrouper(quickBar.budget);
  let enabled = true;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const run = (forceSettle = false) => {
    if (!enabled) {
      return;
    }
    grouper.scan(forceSettle);
    quickBar.mount();
  };

  const syncState = (nextEnabled: boolean, forceSettle = false) => {
    if (enabled === nextEnabled && !forceSettle) {
      return;
    }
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

  run(false);
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (r) => {
    syncState(r?.gmcAssistantEnabled !== false, false);
  });
  chrome.storage?.onChanged?.addListener((changes) => {
    if (changes?.gmcAssistantEnabled) {
      syncState(changes.gmcAssistantEnabled.newValue !== false, true);
    }
  });

  if (win.__gmcAssistantObserver) {
    win.__gmcAssistantObserver.disconnect();
  }
  const observer = new MutationObserver((records) => {
    if (!enabled || isInternalMutation(records)) {
      return;
    }
    if (!debounceTimer) {
      run(false);
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      run(false);
    }, 80);
  });
  win.__gmcAssistantObserver = observer;
  observer.observe(document.body, { childList: true, subtree: true });
})();
