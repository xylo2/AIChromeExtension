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
      const scrollable = typeof curr.scrollTop === "number"
        && curr.scrollHeight > curr.clientHeight;
      if (scrollable) {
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

  /** Construit le contenu interne commun aux bandeaux d'erreur Git. */
  _populateErrorContent(box, titleText, fullErrorText, onClose = null) {
    box.innerHTML = "";
    const topRow = document.createElement("div");
    topRow.className = "gmc-git-error-header";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "❌ " + titleText;
    const btnGroup = document.createElement("div");
    btnGroup.className = "gmc-git-error-actions";
    const copyBtn = this._makeErrorBtn("📋 Copier l'erreur", async () => {
      try { await navigator.clipboard.writeText(fullErrorText); } catch (_e) {}
      copyBtn.textContent = "✅ Copié !";
      setTimeout(() => { copyBtn.textContent = "📋 Copier l'erreur"; }, 1400);
    });
    const askAiBtn = this._makeErrorBtn("→ Envoyer à l'IA", () => {
      const t = String.fromCharCode(96).repeat(3);
      const body = `Erreur Git (${titleText}) :\n${t}text\n${fullErrorText}\n${t}\n`;
      if (this.chat) this.chat.insertPrompt(body, true);
    });
    btnGroup.append(copyBtn, askAiBtn);
    if (typeof onClose === "function") {
      btnGroup.appendChild(this._makeErrorBtn("Fermer", onClose));
    }
    topRow.append(titleSpan, btnGroup);
    const pre = document.createElement("pre");
    pre.className = "gmc-git-error-detail";
    pre.textContent = String(fullErrorText || "Erreur inconnue.");
    box.append(topRow, pre);
  }

  /** Affiche un bandeau d'erreur Git en tête du conteneur avec copie et IA. */
  renderErrorBox(bar, titleText, fullErrorText, existingSnapshot = null) {
    this.preserveScroll(bar, () => {
      let box = bar.querySelector(".gmc-git-error-box");
      if (!box) {
        box = document.createElement("div");
        box.className = "gmc-git-error-box";
        if (typeof bar.insertBefore === "function" && bar.firstChild) {
          bar.insertBefore(box, bar.firstChild);
        } else {
          bar.appendChild(box);
        }
      }
      this._populateErrorContent(box, titleText, fullErrorText);
    }, existingSnapshot);
  }

  /** Ferme la bannière haute d'erreur Git si elle est affichée. */
  removeTopErrorBanner() {
    if (typeof document !== "undefined") {
      document.querySelectorAll?.(".gmc-git-top-banner")?.forEach?.((el) => el.remove?.());
    }
  }

  /** Affiche une bannière d'erreur Git fixe tout en haut de l'écran. */
  showTopErrorBanner(titleText, fullErrorText) {
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    this.removeTopErrorBanner();
    const banner = document.createElement("div");
    banner.className = "gmc-git-error-box gmc-git-top-banner";
    this._populateErrorContent(banner, titleText, fullErrorText, () => banner.remove());
    document.body.appendChild(banner);
  }
  /** Envoie un message au service worker avec timeout et garde. */
  sendRuntimeSafe(payload, onDone, timeoutMs = 20000) {
    if (!chrome.runtime?.id) {
      onDone({ ok: false, error: "Extension rechargée : actualisez (F5)." });
      return;
    }
    let settled = false;
    /** Termine la requête une seule fois et annule le minuteur. */
    const finish = (res) => {
      if (settled) return;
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
        const err = chrome.runtime?.lastError?.message;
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
    const isGoogleSearch = !url.hostname.includes("deepseek.")
      && url.pathname.startsWith("/search");
    if (isGoogleSearch) {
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
      ? String(window.location?.hostname || "web")
      : "web";
    const bt = String.fromCharCode(96);
    return [
      `Mets à jour ${bt}JOURNAL_REORIENTATIONS_IA.md${bt} `
        + `pour la session **${stamp}** (interface : ${host}).`,
      "1. Respecte strictement le gabarit de JOURNAL_INSTRUCTIONS_IA.md.",
      "2. Utilise uniquement les 8 étiquettes d'écarts autorisées.",
      "3. Place la session tout en haut sous l'en-tête (sans tableau)."
    ].join("\n");
  }

  /** Envoie automatiquement la demande de mise à jour du journal. */
  triggerAiJournalUpdate() {
    if (!this.chat?.insertPrompt) return false;
    return Boolean(this.chat.insertPrompt(this.buildAiJournalPrompt(), true));
  }

  /** Crée le bouton ouvrant un nouveau chat vierge avec export. */
  createFreshExportButton() {
    return window.GmcGitPushUiHelper?.createFreshExportButton(this) || null;
  }

  /** Traite le résultat de la requête GIT_PUSH et met à jour la barre. */
  _handlePushResult(bar, pushBtn, manager, res) {
    return window.GmcGitPushUiHelper?.handlePushResult(
      this, bar, pushBtn, manager, res
    );
  }

  /** Crée le bouton d'envoi de la branche courante vers origin. */
  createPushButton(bar, manager) {
    return window.GmcGitPushUiHelper?.createPushButton(this, bar, manager) || null;
  }
}

window.GmcGitCommitUiHelper = GitCommitUiHelper;
