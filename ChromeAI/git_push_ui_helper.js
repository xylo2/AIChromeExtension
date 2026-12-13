// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Boutons de push Git et d'ouverture d'une nouvelle conversation. */
class GitPushUiHelper {
  /** Crée le bouton ouvrant un nouveau chat vierge avec export. */
  static createFreshExportButton(ui) {
    const freshBtn = document.createElement("button");
    freshBtn.type = "button";
    freshBtn.className = "gmc-git-btn-verify";
    freshBtn.textContent = "🆕 Nouveau chat & Exporter";
    freshBtn.title = "Ouvre un nouveau chat vierge et réexporte le projet";
    freshBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      freshBtn.blur?.();
      freshBtn.disabled = true;
      freshBtn.textContent = "⏳ Nouveau chat...";
      const targetUrl = ui.buildFreshChatUrl(window.location.href);
      /** Redirige l'onglet vers la nouvelle conversation. */
      const navigate = () => {
        window.location.href = targetUrl;
      };
      if (chrome.storage?.local) {
        chrome.storage.local.set(
          { pendingFreshExportAt: Date.now() },
          navigate
        );
      } else {
        navigate();
      }
    });
    return freshBtn;
  }

  /** Traite le résultat de la requête GIT_PUSH et met à jour la barre. */
  static async handlePushResult(ui, bar, pushBtn, manager, res) {
    if (res?.ok) {
      ui.preserveScroll(bar, () => {
        pushBtn.textContent = "✅ Push origin OK";
        pushBtn.title = res.output || "Push effectué";
        pushBtn.classList.add("state-pass");
        bar.querySelector(".gmc-git-error-box")?.remove();
        if (res.ci_url && !bar.querySelector(".gmc-git-ci-btn")) {
          const ciBtn = document.createElement("button");
          ciBtn.type = "button";
          ciBtn.className = "gmc-git-btn-verify gmc-git-ci-btn";
          ciBtn.textContent = "🔗 Voir CI GitHub";
          ciBtn.title = res.ci_url;
          ciBtn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            window.open?.(res.ci_url, "_blank", "noopener");
          });
          bar.appendChild(ciBtn);
        }
      });
      return;
    }
    const fullErr = res?.error || "Erreur git push (aucun détail reçu).";
    const shortErr = manager.extractPushErrorSummary(fullErr);
    try {
      await navigator.clipboard.writeText(fullErr);
    } catch (_err) {
      // Presse-papiers indisponible.
    }
    ui.preserveScroll(bar, () => {
      pushBtn.disabled = false;
      pushBtn.textContent = "❌ " + shortErr.slice(0, 75);
      pushBtn.classList.add("state-fail");
    });
    ui.renderErrorBox(bar, "Détail de l'erreur git push", fullErr);
  }

  /** Crée le bouton d'envoi de la branche courante vers origin. */
  static createPushButton(ui, bar, manager) {
    const pushBtn = document.createElement("button");
    pushBtn.type = "button";
    pushBtn.className = "gmc-git-push-btn";
    pushBtn.textContent = "🚀 git push origin HEAD";
    pushBtn.title = "Pousse la branche courante vers origin";
    pushBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      pushBtn.blur?.();
      ui.preserveScroll(bar, () => {
        pushBtn.disabled = true;
        pushBtn.classList.remove("state-fail", "state-pass");
        pushBtn.textContent = "⏳ Push en cours...";
      });
      const proj = String(manager?.activeProject || "").trim();
      const msg = {
        type: "GIT_PUSH",
        project: proj,
        remote: "origin",
        branch: "HEAD"
      };
      ui.sendRuntimeSafe(
        msg,
        (r) => GitPushUiHelper.handlePushResult(ui, bar, pushBtn, manager, r),
        68000
      );
    });
    return pushBtn;
  }
}

window.GmcGitPushUiHelper = GitPushUiHelper;
