// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détecteur des fichiers cités par l'IA dans la dernière bulle de réponse
 * avec résolution multi-projet via watch_clipboard et dépôt en un clic.
 */
class FileRequestDetectorManager {
  /** Initialise le détecteur avec l'injecteur de chat et le pont background. */
  constructor(chatInjector, sendBgMessage, tokenBudget = null, getActiveProjectFn = null, onSwitchProjectFn = null) {
    this.chat = chatInjector; this.sendBgMessage = sendBgMessage; this.budget = tokenBudget;
    this.getActiveProject = typeof getActiveProjectFn === "function" ? getActiveProjectFn : () => "";
    this.onSwitchProject = typeof onSwitchProjectFn === "function" ? onSwitchProjectFn : null;
    this.lastSignature = ""; this.suppressedSignature = ""; this.barEl = null;
    this.LEAF_TURN_SEL = '[data-aim-turn], model-response, .ds-markdown, .ds-message, .pWvJNd';
    this.OUTER_TURN_SEL = '.mZJni, [data-scope-id="turn"], [data-turn-id], message-content';
    this.EXT_RE = /^(?:\.\.[\\/])?(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.(?:py|js|mjs|cjs|ts|jsx|tsx|css|html|json|md|ini|toml|ya?ml|sh|bat|ps1|sql|cfg|txt)$/i;
    this.INLINE_FILE_RE = /(?:^|[\s`"'(\[*_«“‘•◦▪▸►–—→:;,-])((?:\.\.[\\/])?(?:[A-Za-z0-9_.-]+[\\/])*[A-Za-z0-9_.-]+\.(?:py|js|mjs|cjs|ts|jsx|tsx|css|html|json|md|ini|toml|ya?ml|sh|bat|ps1|sql|cfg|txt))(?=$|[\s`"')\]*_»”’•◦▪▸►–—.,:;!?#])/gi;
    this.PROVIDED_TAG_RE = /===\s*(?:FILE(?:_PART)?|DELETE_FILE):\s*([^|=\n]+?)(?:\s*\|\s*\d+\/\d+)?\s*===/g;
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

  /** Retourne le dernier conteneur de réponse de l'assistant contenant du texte ou des candidats. */
  findLastAssistantTurn() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
    const isOwn = (el) => Boolean(el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar"));
    const pickBest = (sel) => {
      const all = Array.from(document.querySelectorAll(sel)).filter((el) => !isOwn(el));
      const leaves = all.filter((el) => !all.some((other) => other !== el && el.contains?.(other)));
      const ordered = [...leaves].reverse();
      for (const el of ordered) { if (this.isTurnVisible(el) && this.extractCandidatePaths(el).length > 0) return el; }
      for (const el of ordered) { if (this.isTurnVisible(el) && String(el.textContent || "").trim().length > 10) return el; }
      return leaves.at(-1) || null;
    };
    const found = pickBest(this.LEAF_TURN_SEL) || pickBest(this.OUTER_TURN_SEL);
    if (found) return found;
    const blocks = Array.from(document.querySelectorAll("main, [role='main']")).filter((el) => !isOwn(el));
    return blocks.length > 0 ? blocks.at(-1) : null;
  }
  /** Recense les chemins déjà générés en blocs FILE/FILE_PART par l'IA dans la bulle. */
  collectProvidedBlockPaths(turnEl) {
    const exactLow = new Set();
    const baseLow = new Set();
    const register = (rawPath) => {
      const norm = String(rawPath || "").trim().replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
      if (!norm) return;
      exactLow.add(norm);
      const parts = norm.split("/").filter(Boolean);
      if (parts.length > 1) exactLow.add(parts.slice(1).join("/"));
      if (parts.at(-1)) baseLow.add(parts.at(-1));
    };
    const scanText = (txt) => {
      const raw = String(txt || "");
      this.PROVIDED_TAG_RE.lastIndex = 0;
      let m = this.PROVIDED_TAG_RE.exec(raw);
      while (m) { register(m.at(1)); m = this.PROVIDED_TAG_RE.exec(raw); }
    };
    const registerPurgedLabel = (rawTxt) => {
      const head = String(rawTxt || "").trim().replace(/^✅\s*/, "").split(/\s+—\s+/)[0].split(/\s+\|\s+/)[0].trim();
      if (head && this.EXT_RE.test(head)) register(head);
    };
    scanText(turnEl?.textContent || "");
    if (typeof turnEl?.querySelectorAll === "function") {
      for (const pre of Array.from(turnEl.querySelectorAll("pre"))) {
        if (pre.getAttribute?.("data-gmc-purged") === "true") registerPurgedLabel(pre.textContent); else scanText(pre.textContent || "");
      }
      for (const sp of Array.from(turnEl.querySelectorAll(".gmc-placeholder-main span, .gmc-group-row span"))) registerPurgedLabel(sp.textContent);
    }
    return { exactLow, baseLow };
  }

  /** Extrait les candidats de chemins de fichiers depuis les balises code, listes et texte. */
  extractCandidatePaths(turnEl) {
    if (!turnEl) return [];
    const seen = new Set();
    const seenLow = new Set();
    const provided = this.collectProvidedBlockPaths(turnEl);
    const addCandidate = (raw) => {
      const clean = String(raw || "").trim().replace(/^[`"'(\[*_«“‘•◦▪▸►–—→-]+|[`"')\]*_»”’.,:;!?#]+$/g, "").replace(/\\/g, "/");
      if (!clean || clean.includes("://") || !this.EXT_RE.test(clean) || /^(?:e\.g|ex|v\d+\.\d+)\./i.test(clean)) return;
      const low = clean.toLowerCase();
      const base = low.split("/").at(-1) || "";
      if (provided.exactLow.has(low) || (base && provided.baseLow.has(base)) || seenLow.has(low)) return;
      seenLow.add(low);
      seen.add(clean);
    };
    const scanInline = (txt) => {
      const raw = String(txt || "");
      this.INLINE_FILE_RE.lastIndex = 0;
      let m = this.INLINE_FILE_RE.exec(raw);
      while (m) { addCandidate(m.at(1)); m = this.INLINE_FILE_RE.exec(raw); }
    };
    if (typeof turnEl.querySelectorAll === "function") {
      for (const codeNode of Array.from(turnEl.querySelectorAll("code, li"))) {
        if (!codeNode.closest?.("pre, .gmc-placeholder, .gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar")) {
          if (codeNode.tagName === "CODE") addCandidate(codeNode.textContent);
          scanInline(codeNode.textContent);
        }
      }
    }
    scanInline(turnEl.textContent);
    const slashBases = new Set(Array.from(seen).filter((p) => p.includes("/")).map((p) => p.split("/").at(-1).toLowerCase()));
    const all = Array.from(seen).filter((p) => p.includes("/") || !slashBases.has(p.toLowerCase()));
    const filtered = all.filter((p) => p.split("/").at(-1)?.toLowerCase() !== "instructions_ia.md");
    return filtered.length > 0 ? filtered : all;
  }
  /** Purge le cache de détection et retire la barre lors d'un changement de projet. */
  resetCache() {
    this.lastSignature = "";
    this.suppressedSignature = "";
    if (this.barEl) { this.barEl.remove(); this.barEl = null; }
  }

  /** Supprime la barre d'action injectée et mémorise la signature si soumise. */
  clearBar(suppressCurrent = false) {
    if (suppressCurrent && this.lastSignature) this.suppressedSignature = this.lastSignature;
    if (this.barEl) { this.barEl.remove(); this.barEl = null; }
  }

  /** Copie le contenu dans le presse-papiers si le compositeur rejette la pièce jointe. */
  async copyFallbackToClipboard(content) {
    if (window.GmcBlockAckHelper?.writeClipboardSafe) return window.GmcBlockAckHelper.writeClipboardSafe(content);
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
    cb.type = "checkbox"; cb.checked = false;
    cb.addEventListener("change", onToggleFn);
    lbl.appendChild(cb);
    lbl.appendChild(document.createTextNode(` Inclure les tests liés (${relatedTests.length})`));
    return { lbl, cb };
  }

  /** Crée le bouton principal de dépôt des fichiers résolus. */
  createAttachButton(foundPaths, getIncludeTestsFn) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "gmc-file-req-btn";
    btn.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.attachResolvedBundle(foundPaths, getIncludeTestsFn(), btn); });
    return btn;
  }

  /** Crée le bouton de bascule rapide vers un projet frère détecté. */
  createSwitchProjectButton(suggestedProject) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "gmc-file-req-btn gmc-file-req-switch-btn";
    btn.textContent = `🔄 Basculer vers ${suggestedProject}`;
    btn.title = `Sélectionner le projet ${suggestedProject} dans le menu`;
    btn.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.resetCache(); if (this.onSwitchProject) this.onSwitchProject(suggestedProject); });
    return btn;
  }

  /** Formate la liste explicite des noms de fichiers identifiés. */
  formatFoundSummary(foundPaths, missingPaths = []) {
    const shortNames = foundPaths.map((p) => String(p).split("/").at(-1) || p);
    return `📄 ${shortNames.join(", ")}${missingPaths.length > 0 ? ` • ${missingPaths.length} introuvable(s)` : ""}`;
  }

  /** Construit et insère la barre compacte en pied de bulle de réponse IA. */
  renderActionBar(turnEl, foundPaths, relatedTests, missingPaths = [], suggestedProject = "") {
    this.clearBar(false);
    if (!turnEl || foundPaths.length === 0) return;
    const bar = document.createElement("div"); bar.className = "gmc-file-req-bar";
    const info = document.createElement("span"); info.className = "gmc-file-req-info";
    info.textContent = this.formatFoundSummary(foundPaths, missingPaths);
    info.title = [...foundPaths, ...(missingPaths.length > 0 ? ["--- Introuvables ---", ...missingPaths] : [])].join("\n");
    bar.appendChild(info);
    let testCb = null;
    const attachBtn = this.createAttachButton(foundPaths, () => Boolean(testCb?.checked));
    const syncLabel = () => { attachBtn.textContent = `📎 Joindre ${foundPaths.length + (testCb?.checked ? relatedTests.length : 0)} fichier(s)`; };
    if (relatedTests.length > 0) { const built = this.buildTestsCheckboxLabel(relatedTests, syncLabel); testCb = built.cb; bar.appendChild(built.lbl); }
    syncLabel(); bar.appendChild(attachBtn);
    const cleanSuggested = String(suggestedProject || "").trim();
    if (cleanSuggested && cleanSuggested.toLowerCase() !== String(this.getActiveProject() || "").trim().toLowerCase() && this.onSwitchProject) bar.appendChild(this.createSwitchProjectButton(cleanSuggested));
    turnEl.appendChild(bar); this.barEl = bar;
  }

  /** Analyse la dernière bulle IA et affiche la barre si des fichiers existent sur disque. */
  scanLastTurn(watcherRunning = true) {
    if (!watcherRunning || !this.sendBgMessage) { this.clearBar(false); return; }
    const turnEl = this.findLastAssistantTurn();
    const candidates = this.extractCandidatePaths(turnEl);
    if (candidates.length === 0) { this.lastSignature = ""; this.clearBar(false); return; }
    const proj = String(this.getActiveProject() || "").trim();
    const turnLen = String(turnEl?.textContent || "").length;
    const sig = `${proj}|${turnLen}|${candidates.join(",")}`;
    const barAlive = Boolean(this.barEl && this.barEl.isConnected !== false && turnEl?.contains?.(this.barEl));
    if (sig === this.suppressedSignature || (sig === this.lastSignature && barAlive)) return;
    this.suppressedSignature = ""; this.lastSignature = sig;
    this.sendBgMessage({ type: "RESOLVE_REQUESTED_FILES", paths: candidates, includeTests: false, project: proj }, (res) => {
      if (this.suppressedSignature === sig) return;
      if (!res?.ok || !Array.isArray(res.found_paths) || res.found_paths.length === 0) { this.lastSignature = ""; this.clearBar(false); return; }
      this.renderActionBar(turnEl, res.found_paths, Array.isArray(res.related_test_paths) ? res.related_test_paths : [], Array.isArray(res.missing_paths) ? res.missing_paths : [], res.suggested_project || "");
    });
  }
}
window.GmcFileRequestDetectorManager = FileRequestDetectorManager;
