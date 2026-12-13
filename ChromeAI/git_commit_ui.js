// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Rendu des erreurs Git, maintien de scroll et boutons post-commit. */
class GitCommitUiHelper {
  /** Initialise l'assistant UI avec l'injecteur de chat actif. */
  constructor(chatInjector) {
    this.chat = chatInjector;
  }

  /** Capture la position courante de scroll fenêtre et conteneurs. */
  captureScrollState(anchorEl) {
    const winX = typeof window !== "undefined" ? (window.scrollX || 0) : 0;
    const winY = typeof window !== "undefined" ? (window.scrollY || 0) : 0;
    const scrollers = [];
    let curr = anchorEl;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (typeof curr.scrollTop === "number" && curr.scrollHeight > curr.clientHeight) {
        scrollers.push([curr, curr.scrollTop, curr.scrollLeft || 0]);
      }
      curr = curr.parentElement;
    }
    return { winX, winY, scrollers };
  }

  /** Restaure immédiatement et à la frame suivante le scroll capturé. */
  restoreScrollState(snapshot) {
    if (!snapshot) return;
    /** Applique les coordonnées de scroll capturées. */
    const apply = () => {
      for (const [el, top, left] of snapshot.scrollers) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
      const moved = typeof window !== "undefined"
        && typeof window.scrollTo === "function"
        && (window.scrollY !== snapshot.winY || window.scrollX !== snapshot.winX);
      if (moved) window.scrollTo(snapshot.winX, snapshot.winY);
    };
    apply();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(apply);
  }

  /** Exécute une mutation DOM en figeant la position de scroll. */
  preserveScroll(anchorEl, mutatorFn, existingSnapshot = null) {
    const snap = existingSnapshot || this.captureScrollState(anchorEl);
    const res = mutatorFn();
    this.restoreScrollState(snap);
    return res;
  }
  /** Crée un bouton d'action pour l'encadré d'erreur Git. */
  _makeErrorBtn(label, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-git-error-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  /** Affiche un encadré d'erreur Git avec boutons copie et IA. */
  renderErrorBox(bar, titleText, fullErrorText, existingSnapshot = null) {
    this.preserveScroll(bar, () => {
      let box = bar.querySelector(".gmc-git-error-box");
      if (!box) {
        box = document.createElement("div");
        box.className = "gmc-git-error-box";
        bar.appendChild(box);
      }
      box.innerHTML = "";
      const topRow = document.createElement("div");
      topRow.className = "gmc-git-error-header";
      const titleSpan = document.createElement("span");
      titleSpan.textContent = "❌ " + titleText;
      const btnGroup = document.createElement("div");
      btnGroup.className = "gmc-git-error-actions";
      const copyBtn = this._makeErrorBtn("📋 Copier l'erreur", async () => {
        try {
          await navigator.clipboard.writeText(fullErrorText);
        } catch (_err) {
          // Presse-papiers indisponible.
        }
        copyBtn.textContent = "✅ Copié !";
        setTimeout(() => {
          copyBtn.textContent = "📋 Copier l'erreur";
        }, 1400);
      });
      const askAiBtn = this._makeErrorBtn("→ Envoyer à l'IA", () => {
        const t = String.fromCharCode(96).repeat(3);
        const prompt = `Erreur Git (${titleText}) :\n${t}text\n${fullErrorText}\n${t}\n`;
        if (this.chat) {
          this.chat.insertPrompt(prompt, true);
        }
      });
      btnGroup.append(copyBtn, askAiBtn);
      topRow.append(titleSpan, btnGroup);
      const pre = document.createElement("pre");
      pre.className = "gmc-git-error-detail";
      pre.textContent = String(fullErrorText || "Erreur inconnue.");
      box.append(topRow, pre);
    }, existingSnapshot);
  }

  /** Envoie un message au service worker avec timeout et garde. */
  sendRuntimeSafe(payload, onDone, timeoutMs = 20000) {
    if (!chrome.runtime?.id) {
      onDone({ ok: false, error: "Extension rechargée : actualisez (F5)." });
      return;
    }
    let settled = false;
    const finish = (res) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      onDone(res);
    };
    const secs = Math.round(timeoutMs / 1000);
    const timer = setTimeout(() => {
      finish({ ok: false, error: `Délai (${secs}s).` });
    }, timeoutMs);
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        const err = chrome.runtime.lastError?.message;
        const fallback = res || { ok: false, error: "Vide." };
        finish(err ? { ok: false, error: err } : fallback);
      });
    } catch (err) {
      finish({ ok: false, error: err?.message || "Contexte invalidé (F5)." });
    }
  }
  /** Construit l'URL d'une nouvelle conversation vierge. */
  buildFreshChatUrl(currentHref) {
    const url = new URL(currentHref);
    url.hash = "";
    if (!url.hostname.includes("deepseek.") && url.pathname.startsWith("/search")) {
      const udm = url.searchParams.get("udm") || "50";
      const hl = url.searchParams.get("hl");
      url.search = `?udm=${encodeURIComponent(udm)}`
        + (hl ? `&hl=${encodeURIComponent(hl)}` : "");
      return url.toString();
    }
    url.pathname = "/";
    url.search = "";
    return url.toString();
  }

  /** Formate la date locale au format AAAA-MM-JJ HH:MM. */
  formatSessionTimestamp(dateObj = new Date()) {
    /** Formate un entier sur deux chiffres. */
    const pad = (n) => String(n).padStart(2, "0");
    const day = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}`
      + `-${pad(dateObj.getDate())}`;
    return `${day} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  }

  /** Construit le prompt demandant la mise à jour du journal IA. */
  buildAiJournalPrompt() {
    const stamp = this.formatSessionTimestamp(new Date());
    const host = typeof window !== "undefined"
      ? String(window.location?.hostname || "web") : "web";
    const bt = String.fromCharCode(96);
    return [
      `Mets à jour ${bt}JOURNAL_REORIENTATIONS_IA.md${bt} `
        + `pour la session **${stamp}** (interface : ${host}).`,
      "1. Identifie-toi explicitement (nom, modèle/version, plateforme).",
      "2. Recense les réorientations selon les 8 catégories officielles.",
      "3. Ajoute la section horodatée et mets à jour le tableau."
    ].join("\n");
  }

  /** Envoie automatiquement la demande de mise à jour du journal. */
  triggerAiJournalUpdate() {
    if (!this.chat?.insertPrompt) {
      return false;
    }
    return Boolean(this.chat.insertPrompt(this.buildAiJournalPrompt(), true));
  }

  /** Crée le bouton ouvrant un nouveau chat vierge avec export. */
  createFreshExportButton() {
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
      const targetUrl = this.buildFreshChatUrl(window.location.href);
      /** Redirige l'onglet vers la nouvelle conversation. */
      const navigate = () => {
        window.location.href = targetUrl;
      };
      if (chrome.storage?.local) {
        chrome.storage.local.set({ pendingFreshExportAt: Date.now() }, navigate);
      } else {
        navigate();
      }
    });
    return freshBtn;
  }

  /** Traite le résultat de la requête GIT_PUSH et met à jour la barre. */
  async _handlePushResult(bar, pushBtn, manager, res) {
    if (res?.ok) {
      this.preserveScroll(bar, () => {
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
    this.preserveScroll(bar, () => {
      pushBtn.disabled = false;
      pushBtn.textContent = "❌ " + shortErr.slice(0, 75);
      pushBtn.classList.add("state-fail");
    });
    this.renderErrorBox(bar, "Détail de l'erreur git push", fullErr);
  }

  /** Crée le bouton d'envoi de la branche courante vers origin. */
  createPushButton(bar, manager) {
    const pushBtn = document.createElement("button");
    pushBtn.type = "button";
    pushBtn.className = "gmc-git-push-btn";
    pushBtn.textContent = "🚀 git push origin HEAD";
    pushBtn.title = "Pousse la branche courante vers origin";
    pushBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      pushBtn.blur?.();
      this.preserveScroll(bar, () => {
        pushBtn.disabled = true;
        pushBtn.classList.remove("state-fail", "state-pass");
        pushBtn.textContent = "⏳ Push en cours...";
      });
      const proj = String(manager?.activeProject || "").trim();
      const msg = { type: "GIT_PUSH", project: proj, remote: "origin", branch: "HEAD" };
      this.sendRuntimeSafe(msg, (r) => this._handlePushResult(bar, pushBtn, manager, r), 68000);
    });
    return pushBtn;
  }
}

window.GmcGitCommitUiHelper = GitCommitUiHelper;
