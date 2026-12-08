// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détecteur des fichiers cités par l'IA dans la dernière bulle de réponse
 * avec résolution multi-projet via watch_clipboard et dépôt en un clic.
 */
class FileRequestDetectorManager {
  /** Initialise le détecteur avec l'injecteur de chat et le pont background. */
  constructor(chatInjector, sendBgMessage, tokenBudget = null, getActiveProjectFn = null) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.getActiveProject = typeof getActiveProjectFn === "function" ? getActiveProjectFn : () => "";
    this.lastSignature = "";
    this.suppressedSignature = "";
    this.barEl = null;
    this.LEAF_TURN_SEL = '[data-aim-turn], .pWvJNd, model-response, .ds-markdown, .ds-message';
    this.OUTER_TURN_SEL = '.mZJni, [data-scope-id="turn"], [data-turn-id], message-content';
    this.EXT_RE = /^(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.(?:py|js|ts|jsx|tsx|css|html|json|md|ini|toml|ya?ml|sh|txt)$/i;
  }

  /** Indique si un conteneur DOM est visible (y compris display: contents). */
  isTurnVisible(el) {
    if (!el || el.isConnected === false) return false;
    if (typeof window === "undefined" || !window.getComputedStyle) return true;
    try {
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return false;
    } catch (_e) {}
    return true;
  }

  /** Retourne le dernier conteneur de réponse de l'assistant contenant du texte. */
  findLastAssistantTurn() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
    const isOwn = (el) => Boolean(el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar"));
    const leafTurns = Array.from(document.querySelectorAll(this.LEAF_TURN_SEL)).filter((el) => !isOwn(el));
    const singleLeaf = leafTurns.filter((el) => !leafTurns.some((other) => other !== el && el.contains?.(other)));
    for (let i = singleLeaf.length - 1; i >= 0; i -= 1) {
      const el = singleLeaf.at(i);
      if (this.isTurnVisible(el) && String(el.textContent || "").trim().length > 10) return el;
    }
    const outerTurns = Array.from(document.querySelectorAll(this.OUTER_TURN_SEL)).filter((el) => !isOwn(el));
    const singleOuter = outerTurns.filter((el) => !outerTurns.some((other) => other !== el && el.contains?.(other)));
    for (let i = singleOuter.length - 1; i >= 0; i -= 1) {
      const el = singleOuter.at(i);
      if (this.isTurnVisible(el) && String(el.textContent || "").trim().length > 10) return el;
    }
    if (singleLeaf.length > 0) return singleLeaf.at(-1);
    if (singleOuter.length > 0) return singleOuter.at(-1);
    const blocks = Array.from(document.querySelectorAll("main, [role='main']")).filter((el) => !isOwn(el));
    return blocks.length > 0 ? blocks.at(-1) : null;
  }
  /** Extrait les candidats de chemins de fichiers depuis les balises code et le texte. */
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
    const all = Array.from(seen);
    const filtered = all.filter((p) => p.split("/").at(-1)?.toLowerCase() !== "instructions_ia.md");
    return filtered.length > 0 ? filtered : all;
  }

  /** Supprime la barre d'action injectée et mémorise la signature si soumise. */
  clearBar(suppressCurrent = false) {
    if (suppressCurrent && this.lastSignature) {
      this.suppressedSignature = this.lastSignature;
    }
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

  /** Formate la liste explicite des noms de fichiers identifiés. */
  formatFoundSummary(foundPaths, missingPaths = []) {
    const shortNames = foundPaths.map((p) => String(p).split("/").at(-1) || p);
    const missTag = missingPaths.length > 0 ? ` • ${missingPaths.length} introuvable(s)` : "";
    return `📄 ${shortNames.join(", ")}${missTag}`;
  }

  /** Construit et insère la barre compacte en pied de bulle de réponse IA. */
  renderActionBar(turnEl, foundPaths, relatedTests, missingPaths = []) {
    this.clearBar(false);
    if (!turnEl || foundPaths.length === 0) return;
    const bar = document.createElement("div");
    bar.className = "gmc-file-req-bar";
    const info = document.createElement("span");
    info.className = "gmc-file-req-info";
    info.textContent = this.formatFoundSummary(foundPaths, missingPaths);
    const tipLines = [...foundPaths];
    if (missingPaths.length > 0) tipLines.push("--- Introuvables ---", ...missingPaths);
    info.title = tipLines.join("\n");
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
    turnEl.appendChild(bar);
    this.barEl = bar;
  }

  /** Analyse la dernière bulle IA et affiche la barre si des fichiers existent sur disque. */
  scanLastTurn(watcherRunning = true) {
    if (!watcherRunning || !this.sendBgMessage) { this.clearBar(false); return; }
    const turnEl = this.findLastAssistantTurn();
    const candidates = this.extractCandidatePaths(turnEl);
    if (candidates.length === 0) { this.lastSignature = ""; this.clearBar(false); return; }
    const proj = String(this.getActiveProject() || "").trim();
    const sig = `${proj}|${candidates.join(",")}`;
    if (sig === this.suppressedSignature) return;
    if (sig === this.lastSignature && this.barEl?.isConnected) return;
    this.suppressedSignature = "";
    this.lastSignature = sig;
    this.sendBgMessage(
      { type: "RESOLVE_REQUESTED_FILES", paths: candidates, includeTests: false, project: proj },
      (res) => {
        if (this.suppressedSignature === sig) return;
        if (!res?.ok || !Array.isArray(res.found_paths) || res.found_paths.length === 0) { this.clearBar(false); return; }
        const relTests = Array.isArray(res.related_test_paths) ? res.related_test_paths : [];
        const miss = Array.isArray(res.missing_paths) ? res.missing_paths : [];
        this.renderActionBar(turnEl, res.found_paths, relTests, miss);
      }
    );
  }
}
window.GmcFileRequestDetectorManager = FileRequestDetectorManager;
