// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Réinjection contrôlée des content scripts sur les onglets IA
 * ouverts dont le runtimeId diffère de l'instance active.
 */
class GmcBgTabReinjector {
  /** Retourne la liste ordonnée des scripts de l'extension. */
  static getContentScriptsList() {
    if (typeof chrome !== "undefined" && chrome.runtime?.getManifest) {
      const jsList = chrome.runtime.getManifest()?.content_scripts?.[0]?.js;
      if (Array.isArray(jsList) && jsList.length > 0) return jsList;
    }
    return [
      "spill_heuristics.js", "spill_detector.js",
      "prompt_queue_ui.js", "file_attacher_shield.js",
      "file_attacher.js", "chat_injector.js",
      "token_budget_storage.js", "token_budget.js",
      "panel_resize_math.js", "panel_drag_helper.js",
      "prompt_templates.js", "composer_ui.js",
      "composer_buttons.js", "export_prompt_helper.js",
      "export_menu.js", "export_chunk_sender.js",
      "git_push_ui_helper.js", "git_commit_ui.js",
      "git_commit_runner.js", "git_scan_ui_helper.js",
      "git_panel.js", "event_history_diff_ui.js",
      "event_history_panel.js", "todo_panel.js",
      "test_panel.js", "test_args_menu.js",
      "test_actions_helper.js", "test_runner_launcher.js",
      "test_actions.js", "build_package_runner.js",
      "svg_sanitizer.js", "svg_preview.js",
      "suite_banner.js", "suite_prompt_detector.js",
      "block_verifier.js", "block_header_helper.js",
      "block_controls_render.js", "block_controls_ui.js",
      "turn_compactor.js", "turn_group_renderer.js",
      "turn_grouper.js", "block_ack_ui.js",
      "block_ack_helper.js", "block_purge_helper.js",
      "block_manager.js", "file_request_parser.js",
      "file_request_bar_ui.js", "file_request_detector.js",
      "floating_bar_ui.js", "cycle_quota_helper.js",
      "cycle_directives.js", "cycle_action_runner.js",
      "cycle_automation.js", "content_automation.js",
      "watcher_start_dialog.js", "content_events_bindings.js",
      "content_events.js", "content_runtime_handlers.js",
      "content_bootstrap.js", "content.js"
    ];
  }
  /** Réinjecte uniquement content.js si les classes existent. */
  static async injectTabIfNeeded(tabId, scripts) {
    const hasChrome = typeof chrome !== "undefined";
    const runtimeId = hasChrome ? String(chrome.runtime?.id || "") : "";
    const probe = await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      args: [runtimeId],
      func: (expectedId) => {
        const sameLive = window.__gmcInitialized === true
          && Boolean(expectedId)
          && window.__gmcRuntimeId === expectedId;
        if (sameLive) return "skip";
        if (typeof window.__gmcStopPreviousInstance === "function") {
          try { window.__gmcStopPreviousInstance(); } catch (_err) {}
        }
        window.__gmcInitialized = false;
        window.__gmcRuntimeId = null;
        const staleSel = [
          ".gmc-floating-bar", ".gmc-composer-quick-group",
          ".gmc-budget-pill", ".gmc-file-req-bar",
          ".gmc-prompt-queue-pill", ".gmc-git-panel"
        ].join(", ");
        document.querySelectorAll(staleSel).forEach((n) => n.remove());
        const hasLexical = typeof SpillDetector !== "undefined"
          || typeof ContentAutomationHelper !== "undefined"
          || typeof ContentBootstrapHelper !== "undefined"
          || typeof CycleActionRunner !== "undefined"
          || typeof ContentEventsController !== "undefined"
          || Boolean(window.GmcCodeBlockManager)
          || Boolean(window.GmcContentEventsController);
        return hasLexical ? "entry_only" : "full";
      }
    });
    const mode = probe?.[0]?.result || "full";
    if (mode === "skip") return;
    if (mode === "entry_only") {
      await chrome.scripting.executeScript({
        target: { tabId },
        world: "ISOLATED",
        files: ["content.js"]
      });
      return;
    }
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ["styles.css"]
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      files: scripts
    });
  }

  /** Réinjecte les scripts sur tous les onglets IA supportés. */
  static async reinjectAll() {
    if (!chrome.scripting) return;
    const dsRoot = ["deepseek", "com"].join(".");
    const dsApex = `*://${dsRoot}/*`;
    const dsSub = `*://*.${dsRoot}/*`;
    const gUrls = ["com/*", "fr/*"].map((t) => `*://*.google.${t}`);
    const urls = [...gUrls, dsApex, dsSub];
    const scripts = GmcBgTabReinjector.getContentScriptsList();
    try {
      let tabs = await chrome.tabs.query({ url: urls });
      if (!Array.isArray(tabs) || tabs.length === 0) {
        const allTabs = await chrome.tabs.query({});
        tabs = (allTabs || []).filter((t) => {
          const u = String(t?.url || "");
          return u.includes("google.") || u.includes(dsRoot);
        });
      }
      for (const tab of tabs) {
        if (!tab.id) continue;
        try {
          await GmcBgTabReinjector.injectTabIfNeeded(tab.id, scripts);
        } catch (_tabErr) {}
      }
    } catch (_err) {}
  }
}
globalThis.GmcBgTabReinjector = GmcBgTabReinjector;
