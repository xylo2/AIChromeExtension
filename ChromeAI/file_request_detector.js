// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détecteur des fichiers cités par l'IA dans la dernière bulle de réponse
 * avec résolution multi-projet via watch_clipboard et dépôt en un clic.
 */
class FileRequestDetectorManager {
  /** Initialise le détecteur avec l'injecteur de chat et le pont. */
  constructor(
    chatInjector,
    sendBgMessage,
    tokenBudget = null,
    getActiveProjectFn = null,
    onSwitchProjectFn = null
  ) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.getActiveProject = typeof getActiveProjectFn === "function"
      ? getActiveProjectFn
      : () => "";
    this.onSwitchProject = typeof onSwitchProjectFn === "function"
      ? onSwitchProjectFn
      : null;
    this.parser = window.GmcFileRequestParser
      ? new window.GmcFileRequestParser()
      : null;
    this.lastSignature = "";
    this.suppressedSignature = "";
    this.barEl = null;
    this.LEAF_TURN_SEL = [
      "[data-aim-turn]",
      "model-response",
      ".ds-markdown",
      ".ds-message",
      ".pWvJNd"
    ].join(", ");
    this.OUTER_TURN_SEL = [
      ".mZJni",
      '[data-scope-id="turn"]',
      "[data-turn-id]",
      "message-content"
    ].join(", ");
  }

  /** Délègue l'extraction des chemins candidats à FileRequestParser. */
  extractCandidatePaths(turnEl) {
    if (this.parser) return this.parser.extractCandidatePaths(turnEl);
    return new FileRequestParser().extractCandidatePaths(turnEl);
  }

  /** Indique si un conteneur DOM est visible. */
  isTurnVisible(el) {
    if (!el || el.isConnected === false) return false;
    if (typeof window === "undefined" || !window.getComputedStyle) return true;
    try {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden";
    } catch (_e) {
      return true;
    }
  }
  /** Retourne le dernier conteneur de réponse de l'assistant. */
  findLastAssistantTurn() {
    const hasDoc = typeof document !== "undefined"
      && typeof document.querySelectorAll === "function";
    if (!hasDoc) return null;
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar";
    /** Indique si le nœud appartient à l'interface de l'extension. */
    const isOwn = (el) => Boolean(el.closest?.(ownSel));
    /** Sélectionne le dernier tour feuille contenant des candidats ou du texte. */
    const pickBest = (sel) => {
      const all = Array.from(document.querySelectorAll(sel)).filter(
        (el) => !isOwn(el)
      );
      const leaves = all.filter(
        (el) => !all.some((other) => other !== el && el.contains?.(other))
      );
      const ordered = [...leaves].reverse();
      for (const el of ordered) {
        if (this.isTurnVisible(el) && this.extractCandidatePaths(el).length > 0) {
          return el;
        }
      }
      for (const el of ordered) {
        const len = String(el.textContent || "").trim().length;
        if (this.isTurnVisible(el) && len > 10) return el;
      }
      return leaves.at(-1) || null;
    };
    const found = pickBest(this.LEAF_TURN_SEL) || pickBest(this.OUTER_TURN_SEL);
    if (found) return found;
    const blocks = Array.from(
      document.querySelectorAll("main, [role='main']")
    ).filter((el) => !isOwn(el));
    return blocks.length > 0 ? blocks.at(-1) : null;
  }

  /** Purge le cache de détection et retire la barre. */
  resetCache() {
    this.lastSignature = "";
    this.suppressedSignature = "";
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }

  /** Supprime la barre d'action injectée et mémorise la signature. */
  clearBar(suppressCurrent = false) {
    if (suppressCurrent && this.lastSignature) {
      this.suppressedSignature = this.lastSignature;
    }
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }
  /** Copie le contenu dans le presse-papiers en repli. */
  async copyFallbackToClipboard(content) {
    if (window.GmcBlockAckHelper?.writeClipboardSafe) {
      return window.GmcBlockAckHelper.writeClipboardSafe(content);
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(content);
        return true;
      } catch (_e) {}
    }
    return false;
  }

  /** Dépose les fichiers résolus dans le compositeur sans envoi. */
  attachResolvedBundle(paths, includeTests, attachBtn) {
    const canDrop = this.chat?.dropFile
      || this.chat?.attacher?.dropFileVerified;
    if (!this.sendBgMessage || !canDrop) return;
    const origLabel = attachBtn.textContent;
    attachBtn.disabled = true;
    attachBtn.textContent = "⏳ Préparation...";
    const msg = {
      type: "RESOLVE_REQUESTED_FILES",
      paths,
      includeTests: Boolean(includeTests),
      project: this.getActiveProject()
    };
    this.sendBgMessage(msg, async (res) => {
      attachBtn.disabled = false;
      if (!res?.ok || !res.content) {
        const reason = String(res?.error || "").trim();
        attachBtn.textContent = reason ? `❌ ${reason}` : "❌ Introuvable";
        setTimeout(() => {
          attachBtn.textContent = origLabel;
        }, 2500);
        return;
      }
      const fname = res.filename || "requested_files.txt";
      const attached = this.chat?.attacher?.dropFileVerified
        ? await this.chat.attacher.dropFileVerified(fname, res.content)
        : Boolean(this.chat.dropFile(fname, res.content, false));
      if (!attached) {
        const copied = await this.copyFallbackToClipboard(res.content);
        attachBtn.textContent = copied
          ? "⚠️ Copié (Ctrl+V pour coller)"
          : "❌ Échec dépôt pièce jointe";
        setTimeout(() => {
          attachBtn.textContent = origLabel;
        }, 3500);
        return;
      }
      this.budget?.recordManualAttachment?.(fname, res.content.length);
      attachBtn.textContent = `✅ ${res.file_count} fichier(s) déposé(s)`;
      setTimeout(() => {
        attachBtn.textContent = origLabel;
      }, 2200);
    });
  }
  /** Crée le libellé à case à cocher pour inclure les tests liés. */
  buildTestsCheckboxLabel(relatedTests, onToggleFn) {
    const lbl = document.createElement("label");
    lbl.className = "gmc-file-req-tests-label";
    lbl.title = relatedTests.join("\n");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = false;
    cb.addEventListener("change", onToggleFn);
    lbl.appendChild(cb);
    const txt = ` Inclure les tests liés (${relatedTests.length})`;
    lbl.appendChild(document.createTextNode(txt));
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

  /** Crée le bouton de bascule rapide vers un projet frère détecté. */
  createSwitchProjectButton(suggestedProject) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-file-req-btn gmc-file-req-switch-btn";
    btn.textContent = `🔄 Basculer vers ${suggestedProject}`;
    btn.title = `Sélectionner le projet ${suggestedProject} dans le menu`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.resetCache();
      if (this.onSwitchProject) this.onSwitchProject(suggestedProject);
    });
    return btn;
  }

  /** Formate la liste explicite des noms de fichiers identifiés. */
  formatFoundSummary(foundPaths, missingPaths = []) {
    const shortNames = foundPaths.map((p) => String(p).split("/").at(-1) || p);
    const missTxt = missingPaths.length > 0
      ? ` • ${missingPaths.length} introuvable(s)`
      : "";
    return `📄 ${shortNames.join(", ")}${missTxt}`;
  }
  /** Construit et insère la barre compacte en pied de bulle IA. */
  renderActionBar(
    turnEl,
    foundPaths,
    relatedTests,
    missingPaths = [],
    suggestedProject = ""
  ) {
    this.clearBar(false);
    if (!turnEl || foundPaths.length === 0) return;
    const bar = document.createElement("div");
    bar.className = "gmc-file-req-bar";
    const info = document.createElement("span");
    info.className = "gmc-file-req-info";
    info.textContent = this.formatFoundSummary(foundPaths, missingPaths);
    const extraMissing = missingPaths.length > 0
      ? ["--- Introuvables ---", ...missingPaths]
      : [];
    info.title = [...foundPaths, ...extraMissing].join("\n");
    bar.appendChild(info);
    let testCb = null;
    const attachBtn = this.createAttachButton(
      foundPaths,
      () => Boolean(testCb?.checked)
    );
    /** Actualise le libellé du bouton selon l'inclusion des tests. */
    const syncLabel = () => {
      const extraCount = testCb?.checked ? relatedTests.length : 0;
      const total = foundPaths.length + extraCount;
      attachBtn.textContent = `📎 Joindre ${total} fichier(s)`;
    };
    if (relatedTests.length > 0) {
      const built = this.buildTestsCheckboxLabel(relatedTests, syncLabel);
      testCb = built.cb;
      bar.appendChild(built.lbl);
    }
    syncLabel();
    bar.appendChild(attachBtn);
    const cleanSuggested = String(suggestedProject || "").trim();
    const curProj = String(this.getActiveProject() || "").trim().toLowerCase();
    const canSwitch = cleanSuggested
      && cleanSuggested.toLowerCase() !== curProj
      && this.onSwitchProject;
    if (canSwitch) {
      bar.appendChild(this.createSwitchProjectButton(cleanSuggested));
    }
    turnEl.appendChild(bar);
    this.barEl = bar;
  }

  /** Interroge le watcher pour résoudre les chemins candidats détectés. */
  _resolveAndRenderTurn(turnEl, candidates, proj, sig) {
    const msg = {
      type: "RESOLVE_REQUESTED_FILES",
      paths: candidates,
      includeTests: false,
      project: proj
    };
    this.sendBgMessage(msg, (res) => {
      if (this.suppressedSignature === sig) return;
      const hasFound = res?.ok
        && Array.isArray(res.found_paths)
        && res.found_paths.length > 0;
      if (!hasFound) {
        this.lastSignature = "";
        this.clearBar(false);
        return;
      }
      const relTests = Array.isArray(res.related_test_paths)
        ? res.related_test_paths
        : [];
      const missPaths = Array.isArray(res.missing_paths)
        ? res.missing_paths
        : [];
      this.renderActionBar(
        turnEl,
        res.found_paths,
        relTests,
        missPaths,
        res.suggested_project || ""
      );
    });
  }

  /** Analyse la dernière bulle IA et affiche la barre si fichiers trouvés. */
  scanLastTurn(watcherRunning = true) {
    if (!watcherRunning || !this.sendBgMessage) {
      this.clearBar(false);
      return;
    }
    const turnEl = this.findLastAssistantTurn();
    const candidates = this.extractCandidatePaths(turnEl);
    if (candidates.length === 0) {
      this.lastSignature = "";
      this.clearBar(false);
      return;
    }
    const proj = String(this.getActiveProject() || "").trim();
    const textLen = String(turnEl?.textContent || "").length;
    const sig = `${proj}|${textLen}|${candidates.join(",")}`;
    const barAlive = Boolean(
      this.barEl
      && this.barEl.isConnected !== false
      && turnEl?.contains?.(this.barEl)
    );
    if (sig === this.suppressedSignature || (sig === this.lastSignature && barAlive)) {
      return;
    }
    this.suppressedSignature = "";
    this.lastSignature = sig;
    this._resolveAndRenderTurn(turnEl, candidates, proj, sig);
  }
}
window.GmcFileRequestDetectorManager = FileRequestDetectorManager;
