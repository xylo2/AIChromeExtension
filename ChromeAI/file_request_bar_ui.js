// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Rendu de la barre flottante de fichiers demandés et dépôt.
 */
class FileRequestBarUiHelper {
  /** Copie le contenu dans le presse-papiers en repli. */
  static async copyFallbackToClipboard(content) {
    if (window.GmcBlockAckHelper?.writeClipboardSafe) {
      return window.GmcBlockAckHelper.writeClipboardSafe(content);
    }
    if (navigator?.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(content);
        return true;
      } catch (_e) {}
    }
    return false;
  }

  /** Restaure le bouton et libère le verrou après délai. */
  static _scheduleButtonRestore(detector, attachBtn, origLabel, delayMs) {
    setTimeout(() => {
      detector.isAttaching = false;
      attachBtn.disabled = false;
      attachBtn.textContent = origLabel;
    }, delayMs);
  }
  /** Dépose les fichiers résolus dans le compositeur sans envoi. */
  static attachResolvedBundle(detector, paths, includeTests, attachBtn) {
    const canDrop = detector.chat?.dropFile
      || detector.chat?.attacher?.dropFileVerified;
    if (!detector.sendBgMessage || !canDrop || detector.isAttaching) return;
    detector.isAttaching = true;
    const origLabel = attachBtn.textContent;
    attachBtn.disabled = true;
    attachBtn.textContent = "⏳ Préparation...";
    const msg = {
      type: "RESOLVE_REQUESTED_FILES",
      paths,
      includeTests: Boolean(includeTests),
      project: detector.getActiveProject()
    };
    detector.sendBgMessage(msg, async (res) => {
      if (!res?.ok || !res.content) {
        const reason = String(res?.error || "").trim();
        attachBtn.textContent = reason ? `❌ ${reason}` : "❌ Introuvable";
        FileRequestBarUiHelper._scheduleButtonRestore(
          detector, attachBtn, origLabel, 2500
        );
        return;
      }
      const fname = res.filename || "requested_files.txt";
      const attached = detector.chat?.attacher?.dropFileVerified
        ? await detector.chat.attacher.dropFileVerified(fname, res.content)
        : Boolean(detector.chat.dropFile(fname, res.content, false));
      if (!attached) {
        const okCopy = await FileRequestBarUiHelper.copyFallbackToClipboard(
          res.content
        );
        attachBtn.textContent = okCopy
          ? "⚠️ Copié (Ctrl+V pour coller)"
          : "❌ Échec dépôt pièce jointe";
        FileRequestBarUiHelper._scheduleButtonRestore(
          detector, attachBtn, origLabel, 3500
        );
        return;
      }
      detector.budget?.recordManualAttachment?.(fname, res.content.length);
      attachBtn.textContent = `✅ ${res.file_count} fichier(s) déposé(s)`;
      FileRequestBarUiHelper._scheduleButtonRestore(
        detector, attachBtn, origLabel, 2200
      );
    });
  }
  /** Crée le libellé à case à cocher pour inclure les tests liés. */
  static buildTestsCheckboxLabel(relatedTests, onToggleFn) {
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
  static createAttachButton(detector, foundPaths, getIncludeTestsFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-file-req-btn";
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      FileRequestBarUiHelper.attachResolvedBundle(
        detector, foundPaths, getIncludeTestsFn(), btn
      );
    });
    return btn;
  }

  /** Crée le bouton de bascule rapide vers un projet frère. */
  static createSwitchProjectButton(detector, suggestedProject) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-file-req-btn gmc-file-req-switch-btn";
    btn.textContent = `🔄 Basculer vers ${suggestedProject}`;
    btn.title = `Sélectionner le projet ${suggestedProject} dans le menu`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      detector.resetCache();
      detector.onSwitchProject?.(suggestedProject);
    });
    return btn;
  }
  /** Formate la liste explicite des noms de fichiers identifiés. */
  static formatFoundSummary(foundPaths, missingPaths = []) {
    const shortNames = foundPaths.map((p) => String(p).split("/").at(-1) || p);
    const missTxt = missingPaths.length > 0
      ? ` • ${missingPaths.length} introuvable(s)`
      : "";
    return `📄 ${shortNames.join(", ")}${missTxt}`;
  }

  /** Construit et insère la barre compacte en pied de bulle. */
  static renderActionBar(
    detector, turnEl, foundPaths, relatedTests,
    missingPaths = [], suggestedProject = ""
  ) {
    if (!turnEl || foundPaths.length === 0) {
      detector.clearBar(false);
      return null;
    }
    const barKey = [
      foundPaths.join(","),
      relatedTests.join(","),
      suggestedProject
    ].join("|");
    const existing = detector.barEl;
    if (existing && existing.isConnected && turnEl.contains(existing)
      && existing.dataset?.gmcBarKey === barKey) {
      return existing;
    }
    detector.clearBar(false);
    const bar = document.createElement("div");
    bar.className = "gmc-file-req-bar";
    bar.dataset ||= {};
    bar.dataset.gmcBarKey = barKey;
    if (bar.style) {
      bar.style.position = "relative";
      bar.style.zIndex = "35";
      bar.style.marginBottom = "52px";
    }
    const info = document.createElement("span");
    info.className = "gmc-file-req-info";
    info.textContent = FileRequestBarUiHelper.formatFoundSummary(
      foundPaths, missingPaths
    );
    const extraMissing = missingPaths.length > 0
      ? ["--- Introuvables ---", ...missingPaths]
      : [];
    info.title = [...foundPaths, ...extraMissing].join("\n");
    bar.appendChild(info);
    let testCb = null;
    const attachBtn = FileRequestBarUiHelper.createAttachButton(
      detector, foundPaths, () => Boolean(testCb?.checked)
    );
    /** Actualise le libellé du bouton selon l'inclusion des tests. */
    const syncLabel = () => {
      const extraCount = testCb?.checked ? relatedTests.length : 0;
      const total = foundPaths.length + extraCount;
      attachBtn.textContent = `📎 Joindre ${total} fichier(s)`;
    };
    if (relatedTests.length > 0) {
      const built = FileRequestBarUiHelper.buildTestsCheckboxLabel(
        relatedTests, syncLabel
      );
      testCb = built.cb;
      bar.appendChild(built.lbl);
    }
    syncLabel();
    bar.appendChild(attachBtn);
    const cleanSuggested = String(suggestedProject || "").trim();
    const curProj = String(detector.getActiveProject() || "").trim().toLowerCase();
    const canSwitch = cleanSuggested
      && cleanSuggested.toLowerCase() !== curProj
      && detector.onSwitchProject;
    if (canSwitch) {
      bar.appendChild(
        FileRequestBarUiHelper.createSwitchProjectButton(detector, cleanSuggested)
      );
    }
    turnEl.appendChild(bar);
    return bar;
  }
}

window.GmcFileRequestBarUiHelper = FileRequestBarUiHelper;
