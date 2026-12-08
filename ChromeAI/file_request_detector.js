// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détecteur des fichiers cités par l'IA dans la dernière bulle de réponse
 * avec résolution disque via watch_clipboard et dépôt simple dans le compositeur.
 */
class FileRequestDetectorManager {
  /** Initialise le détecteur avec l'injecteur de chat et le pont background. */
  constructor(chatInjector, sendBgMessage, tokenBudget = null, getActiveProjectFn = null) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.getActiveProject = typeof getActiveProjectFn === "function" ? getActiveProjectFn : () => "";
    this.lastSignature = "";
    this.barEl = null;
    this.TURN_SEL = '.mZJni, .pWvJNd, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], model-response, .ds-markdown, .ds-message, [data-subtree="aimc"]';
    this.EXT_RE = /^(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.(?:py|js|ts|jsx|tsx|css|html|json|md|ini|toml|ya?ml|sh|txt)$/i;
  }

  /** Extrait les candidats de chemins de fichiers depuis le texte ou les balises code. */
  extractCandidatePaths(turnEl) {
    if (!turnEl) return [];
    const seen = new Set();
    const addCandidate = (raw) => {
      const clean = String(raw || "").trim().replace(/^[`"'(\[]+|[`"')\].,:;!?]+$/g, "").replace(/\\/g, "/");
      if (!clean || clean.includes("://") || !this.EXT_RE.test(clean)) return;
      if (/^(?:e\.g|ex|v\d+\.\d+)\./i.test(clean)) return;
      seen.add(clean);
    };
    if (typeof turnEl.querySelectorAll === "function") {
      for (const codeNode of Array.from(turnEl.querySelectorAll("code"))) {
        if (codeNode.closest?.("pre, .gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar")) continue;
        addCandidate(codeNode.textContent || "");
      }
    }
    const rawText = String(turnEl.textContent || "");
    for (const token of rawText.split(/\s+/)) {
      if (token.includes("/") || token.includes("\\")) addCandidate(token);
    }
    return Array.from(seen);
  }

  /** Retourne le dernier conteneur de réponse de l'assistant contenant du texte. */
  findLastAssistantTurn() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
    const turns = Array.from(document.querySelectorAll(this.TURN_SEL))
      .filter((el) => !el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar"));
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const el = turns[i];
      if (el.offsetParent === null && typeof window !== "undefined" && window.getComputedStyle) continue;
      if (String(el.textContent || "").trim().length > 10) return el;
    }
    if (turns.length > 0) return turns.at(-1);
    const blocks = Array.from(document.querySelectorAll("main, [role='main']"))
      .filter((el) => !el.closest?.(".gmc-floating-bar, .gmc-git-panel"));
    return blocks.length > 0 ? blocks.at(-1) : null;
  }

  /** Supprime la barre d'action injectée si présente. */
  clearBar() {
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }
  /** Copie le contenu dans le presse-papiers si le compositeur rejette la pièce jointe. */
  async copyFallbackToClipboard(content) {
    if (window.GmcBlockAckHelper?.writeClipboardSafe) {
      return window.GmcBlockAckHelper.writeClipboardSafe(content);
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(content); return true; } catch (_e) {}
    }
    return false;
  }

  /** Dépose les fichiers résolus (et tests optionnels) dans le compositeur sans envoi. */
  attachResolvedBundle(paths, includeTests, attachBtn) {
    if (!this.sendBgMessage || (!this.chat?.dropFile && !this.chat?.attacher?.dropFileVerified)) return;
    const origLabel = attachBtn.textContent;
    attachBtn.disabled = true;
    attachBtn.textContent = "⏳ Préparation...";
    this.sendBgMessage(
      { type: "RESOLVE_REQUESTED_FILES", paths, includeTests: Boolean(includeTests), project: this.getActiveProject() },
      async (res) => {
        attachBtn.disabled = false;
        if (!res?.ok || !res.content) {
          const reason = String(res?.error || "").trim();
          attachBtn.textContent = reason ? `❌ ${reason}` : "❌ Introuvable";
          setTimeout(() => { attachBtn.textContent = origLabel; }, 2500);
          return;
        }
        const fname = res.filename || "requested_files.txt";
        const attached = this.chat?.attacher?.dropFileVerified
          ? await this.chat.attacher.dropFileVerified(fname, res.content)
          : Boolean(this.chat.dropFile(fname, res.content, false));
        if (!attached) {
          const copied = await this.copyFallbackToClipboard(res.content);
          attachBtn.textContent = copied ? "⚠️ Copié (Ctrl+V pour coller)" : "❌ Échec dépôt pièce jointe";
          setTimeout(() => { attachBtn.textContent = origLabel; }, 3500);
          return;
        }
        if (this.budget?.recordManualAttachment) this.budget.recordManualAttachment(fname, res.content.length);
        attachBtn.textContent = `✅ ${res.file_count} fichier(s) déposé(s)`;
        setTimeout(() => { attachBtn.textContent = origLabel; }, 2200);
      }
    );
  }

  /** Crée le libellé à case à cocher pour inclure les fichiers de tests liés. */
  buildTestsCheckboxLabel(relatedTests, onToggleFn) {
    const lbl = document.createElement("label");
    lbl.className = "gmc-file-req-tests-label";
    lbl.title = relatedTests.join("\n");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = false;
    cb.addEventListener("change", onToggleFn);
    lbl.appendChild(cb);
    lbl.appendChild(document.createTextNode(` Inclure les tests liés (${relatedTests.length})`));
    return { lbl, cb };
  }

  /** Crée le bouton principal de dépôt des fichiers résolus. */
  createAttachButton(foundPaths, getIncludeTestsFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-file-req-btn";
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.attachResolvedBundle(foundPaths, getIncludeTestsFn(), btn);
    });
    return btn;
  }

  /** Construit et insère la barre compacte juste après le conteneur de tour IA. */
  renderActionBar(turnEl, foundPaths, relatedTests) {
    this.clearBar();
    if (!turnEl || foundPaths.length === 0) return;
    const bar = document.createElement("div");
    bar.className = "gmc-file-req-bar";
    const info = document.createElement("span");
    info.className = "gmc-file-req-info";
    info.textContent = `📄 ${foundPaths.length} fichier(s) cité(s)`;
    info.title = foundPaths.join("\n");
    bar.appendChild(info);
    let testCb = null;
    const attachBtn = this.createAttachButton(foundPaths, () => Boolean(testCb?.checked));
    const syncLabel = () => {
      const total = foundPaths.length + (testCb?.checked ? relatedTests.length : 0);
      attachBtn.textContent = `📎 Joindre ${total} fichier(s)`;
    };
    if (relatedTests.length > 0) {
      const built = this.buildTestsCheckboxLabel(relatedTests, syncLabel);
      testCb = built.cb;
      bar.appendChild(built.lbl);
    }
    syncLabel();
    bar.appendChild(attachBtn);
    if (turnEl.parentNode && typeof turnEl.parentNode.insertBefore === "function") {
      turnEl.parentNode.insertBefore(bar, turnEl.nextSibling || null);
    } else {
      turnEl.appendChild(bar);
    }
    this.barEl = bar;
  }

  /** Analyse la dernière bulle IA et affiche la barre si des fichiers existent sur disque. */
  scanLastTurn(watcherRunning = true) {
    if (!watcherRunning || !this.sendBgMessage) { this.clearBar(); return; }
    const turnEl = this.findLastAssistantTurn();
    const candidates = this.extractCandidatePaths(turnEl);
    if (candidates.length === 0) { this.lastSignature = ""; this.clearBar(); return; }
    const proj = String(this.getActiveProject() || "").trim();
    const sig = `${proj}|${candidates.join(",")}`;
    if (sig === this.lastSignature && this.barEl?.isConnected) return;
    this.lastSignature = sig;
    this.sendBgMessage(
      { type: "RESOLVE_REQUESTED_FILES", paths: candidates, includeTests: false, project: proj },
      (res) => {
        if (!res?.ok || !Array.isArray(res.found_paths) || res.found_paths.length === 0) { this.clearBar(); return; }
        this.renderActionBar(turnEl, res.found_paths, Array.isArray(res.related_test_paths) ? res.related_test_paths : []);
      }
    );
  }
}
window.GmcFileRequestDetectorManager = FileRequestDetectorManager;
