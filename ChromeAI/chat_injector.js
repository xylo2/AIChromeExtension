// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Injection de prompts, file d'attente interactive, pièces jointes et boucliers UI natifs.
 */
class ChatInjector {
  /** Initialise le marqueur triple backtick, le file attacher, la file d'attente et les boucliers. */
  constructor() {
    this.TRIPLE_BACKTICK = "\x60\x60\x60";
    this.attacher = window.GmcChatFileAttacher ? new window.GmcChatFileAttacher(this) : null;
    this.promptQueue = window.GmcPromptQueueHelper ? new window.GmcPromptQueueHelper(this) : null;
    this.HISTORY_TURN_SELECTOR = 'user-query, model-response, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], .mZJni, .ds-message';
    this.installGlobalMicShield();
  }

  /** Retourne le nom de la pièce jointe en attente de validation dans le DOM. */
  get pendingAttachmentName() { return this.attacher ? this.attacher.pendingAttachmentName : ""; }
  /** Définit le nom de la pièce jointe en attente de chargement. */
  set pendingAttachmentName(v) { if (this.attacher) this.attacher.pendingAttachmentName = v; }
  /** Retourne le nombre initial de puces de fichiers avant l'ajout courant. */
  get baselineAttachmentCount() { return this.attacher ? this.attacher.baselineAttachmentCount : 0; }
  /** Mémorise le compteur initial de puces de fichiers dans le compositeur. */
  set baselineAttachmentCount(v) { if (this.attacher) this.attacher.baselineAttachmentCount = v; }

  /** Vérifie qu'un élément DOM est connecté, visible et possède une surface non nulle. */
  isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  /** Délègue la détection du bouton micro natif. */
  isVoiceOrMicButton(el) { return this.attacher ? this.attacher.isVoiceOrMicButton(el) : false; }
  /** Délègue la détection du bouton + / menu d'ajout natif. */
  isAttachOrPlusButton(el) { return this.attacher ? this.attacher.isAttachOrPlusButton(el) : false; }
  /** Délègue la détection d'un bouton d'édition d'ancien prompt. */
  isEditPromptButton(el) { return this.attacher ? this.attacher.isEditPromptButton(el) : false; }
  /** Délègue l'activation des boucliers anti-micro, anti-menu + et anti-édition. */
  armMicShield(durationMs = 2500) { this.attacher?.armShield(durationMs); }
  /** Délègue l'installation de la capture globale des contrôles natifs. */
  installGlobalMicShield() { this.attacher?.installGlobalShield(); }

  /** Recherche tous les nœuds correspondant au sélecteur, y compris dans les Shadow DOM. */
  queryDeepAll(selector, root = document) {
    const results = Array.from(root.querySelectorAll(selector));
    for (const host of root.querySelectorAll("*")) {
      if (host.shadowRoot) results.push(...this.queryDeepAll(selector, host.shadowRoot));
    }
    return results;
  }

  /** Indique si un nœud est situé à l'intérieur d'un tour passé de l'historique. */
  isInsideHistoryTurn(el) {
    return Boolean(el?.closest?.(this.HISTORY_TURN_SELECTOR));
  }
  /** Localise la zone de saisie active du chat en excluant les tours de l'historique. */
  findChatInputElement() {
    const selectors = [
      "textarea#chat-input", "textarea.ds-scroll-area",
      'rich-textarea div[contenteditable="true"]', 'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"][role="combobox"]', 'div[contenteditable="true"][aria-label*="question" i]',
      'div[contenteditable="true"][aria-label*="poser" i]', 'div[contenteditable="true"][aria-label*="prompt" i]',
      'div[contenteditable="true"][aria-label*="message" i]', 'textarea[aria-label*="question" i]',
      'textarea[placeholder*="question" i]', 'textarea[placeholder*="deepseek" i]',
      'div[contenteditable="true"]', "textarea"
    ];
    let fallbackEl = null;
    for (const sel of selectors) {
      const matches = this.queryDeepAll(sel);
      for (let idx = matches.length - 1; idx >= 0; idx--) {
        const el = matches.at(idx);
        if (!el || el.disabled || el.readOnly) continue;
        if (el.closest?.(".gmc-floating-bar, .gmc-git-panel") || this.isInsideHistoryTurn(el)) continue;
        if (!this.isElementVisible(el)) continue;
        if (el.getBoundingClientRect().top >= window.innerHeight * 0.25) return el;
        if (!fallbackEl) fallbackEl = el;
      }
    }
    return fallbackEl;
  }

  /** Indique si un bouton natif doit être ignoré lors de la recherche du bouton d'envoi. */
  isBlockedNativeControl(btn) {
    return this.isVoiceOrMicButton(btn) || this.isAttachOrPlusButton(btn) || this.isEditPromptButton(btn);
  }

  /** Recherche le bouton d'envoi actif associé à la zone de saisie en excluant micro, + et édition. */
  findSubmitButton(inputEl) {
    const keywords = ["envoyer", "send", "submit", "valider", "ask", "poser", "rechercher", "mode ia", "ai mode"];
    const matchesBtn = (btn) => {
      if (!btn || (btn.className && String(btn.className).includes("gmc-")) || this.isBlockedNativeControl(btn)) return false;
      if (this.isInsideHistoryTurn(btn)) return false;
      if (btn.disabled || btn.getAttribute("aria-disabled") === "true" || !this.isElementVisible(btn)) return false;
      if (btn.getAttribute("type") === "submit") return true;
      const meta = [btn.getAttribute("aria-label") || "", btn.getAttribute("title") || "", btn.getAttribute("data-testid") || "", btn.textContent || ""].join(" ").toLowerCase();
      return keywords.some((kw) => meta.includes(kw));
    };
    let container = inputEl ? inputEl.parentElement : document.body;
    for (let depth = 0; depth < 8 && container; depth++) {
      for (const btn of this.queryDeepAll("button, [role='button']", container)) { if (matchesBtn(btn)) return btn; }
      container = container.parentElement;
    }
    const composerBox = this.findComposerContainer(inputEl);
    if (composerBox) {
      const iconBtns = this.queryDeepAll("div[role='button'], button.ds-icon-button, button", composerBox).filter(
        (b) => !String(b.className || "").includes("gmc-") && !this.isBlockedNativeControl(b) && !this.isInsideHistoryTurn(b) && !b.disabled && b.getAttribute("aria-disabled") !== "true" && this.isElementVisible(b) && b.querySelector?.("svg")
      );
      if (iconBtns.length > 0) return iconBtns.at(-1);
    }
    const allButtons = this.queryDeepAll("button, [role='button']");
    for (let idx = allButtons.length - 1; idx >= 0; idx--) { if (matchesBtn(allButtons.at(idx))) return allButtons.at(idx); }
    return null;
  }
  /** Délègue la détection du conteneur du compositeur. */
  findComposerContainer(inputEl) { return this.attacher ? this.attacher.findComposerContainer(inputEl) : document.body; }
  /** Délègue le comptage des puces de pièces jointes. */
  countAttachmentChips(container) { return this.attacher ? this.attacher.countAttachmentChips(container) : 0; }
  /** Délègue la vérification de disponibilité d'une pièce jointe. */
  isAttachmentReady(inputEl, filename) { return this.attacher ? this.attacher.isAttachmentReady(inputEl, filename) : true; }
  /** Délègue la sélection d'un champ input[type="file"] compatible texte. */
  selectCompatibleFileInput(fileInputs) { return this.attacher ? this.attacher.selectCompatibleFileInput(fileInputs) : null; }
  /** Délègue l'ajout d'un fichier texte virtuel dans le compositeur. */
  dropFile(filename, textContent, autoSubmit = true) { this.armMicShield(3500); return this.attacher ? this.attacher.dropFile(filename, textContent, autoSubmit) : false; }

  /** Attend de manière asynchrone la confirmation visuelle d'une pièce jointe. */
  async waitForAttachmentReady(inputEl, filename, maxWaitMs = 550) {
    const deadline = Date.now() + maxWaitMs;
    while (!this.isAttachmentReady(inputEl, filename) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
    const ready = this.isAttachmentReady(inputEl, filename);
    if (!ready) this.pendingAttachmentName = "";
    return ready;
  }

  /** Extrait le texte brut actuellement saisi dans le champ de chat (espaces préservés). */
  getRawInputText(inputEl) { return !inputEl ? "" : (inputEl.tagName === "TEXTAREA" ? String(inputEl.value || "") : String(inputEl.textContent || "")); }
  /** Extrait le texte nettoyé actuellement saisi dans le champ de chat. */
  getInputText(inputEl) { return this.getRawInputText(inputEl).trim(); }
  /** Donne le focus à l'élément sans provoquer de défilement automatique de la page. */
  focusWithoutScroll(el) { if (el && typeof el.focus === "function") { try { el.focus({ preventScroll: true }); } catch (_e) { el.focus(); } } }

  /** Remplace le contenu du champ de saisie et notifie les écouteurs réactifs. */
  setRawInputText(inputEl, text) {
    if (!inputEl) return;
    const val = String(text || "");
    if (inputEl.tagName === "TEXTAREA") {
      inputEl.value = val; inputEl.selectionStart = inputEl.selectionEnd = val.length;
      inputEl.dispatchEvent(new Event("input", { bubbles: true })); return;
    }
    inputEl.textContent = val;
    const ev = typeof InputEvent === "function" ? new InputEvent("input", { bubbles: true, inputType: "insertText", data: val }) : new Event("input", { bubbles: true });
    inputEl.dispatchEvent(ev);
  }

  /** Soumet le message via le bouton d'envoi ou l'événement clavier Entrée. */
  submitChatBox(inputEl) {
    this.armMicShield(2500);
    const targetInput = inputEl || this.findChatInputElement();
    if (!targetInput) return false;
    const submitBtn = this.findSubmitButton(targetInput);
    if (submitBtn && !this.isBlockedNativeControl(submitBtn)) { submitBtn.click(); return true; }
    if (this.getInputText(targetInput) === "") return false;
    this.focusWithoutScroll(targetInput);
    const enterInit = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    targetInput.dispatchEvent(new KeyboardEvent("keydown", enterInit));
    targetInput.dispatchEvent(new KeyboardEvent("keypress", enterInit));
    targetInput.dispatchEvent(new KeyboardEvent("keyup", enterInit));
    return true;
  }
  /** Ré-injecte le texte attendu si une transition SPA a vidé le champ avant envoi. */
  restoreClearedPromptIfNeeded(targetInput, expectedPrompt) {
    if (!targetInput || !expectedPrompt || this.getInputText(targetInput) !== "") return false;
    if (window.GmcPromptQueueHelper?.isPromptAlreadyInHistory?.(expectedPrompt, this.HISTORY_TURN_SELECTOR)) return true;
    this.focusWithoutScroll(targetInput);
    this.setRawInputText(targetInput, expectedPrompt);
    return false;
  }

  /** Attend l'activation du bouton d'envoi et le chargement de la pièce jointe avant soumission. */
  waitAndSubmit(inputEl, minDelayMs = 600, maxWaitMs = 4000, waitForFile = "", expectedPrompt = "") {
    this.armMicShield(maxWaitMs + 1500);
    const startedAt = Date.now(), expectedFile = waitForFile || this.pendingAttachmentName;
    const promptBackup = String(expectedPrompt || this.getInputText(inputEl) || "").trim();
    let clickedOnce = false;
    const trySubmit = () => {
      const targetInput = (inputEl && inputEl.isConnected) ? inputEl : this.findChatInputElement();
      const elapsed = Date.now() - startedAt;
      if (clickedOnce) { this.pendingAttachmentName = ""; return; }
      if (this.restoreClearedPromptIfNeeded(targetInput, promptBackup)) { clickedOnce = true; this.pendingAttachmentName = ""; return; }
      const readyBtn = this.findSubmitButton(targetInput);
      const fileOk = !expectedFile || this.isAttachmentReady(targetInput, expectedFile);
      if (readyBtn && !this.isBlockedNativeControl(readyBtn) && elapsed >= minDelayMs && fileOk) {
        clickedOnce = true; this.pendingAttachmentName = ""; this.armMicShield(2000); readyBtn.click(); return;
      }
      if (elapsed < maxWaitMs) { setTimeout(trySubmit, 220); return; }
      this.pendingAttachmentName = "";
      if (expectedFile && !fileOk) return;
      this.submitChatBox(targetInput);
    };
    setTimeout(trySubmit, Math.min(minDelayMs, 250));
  }

  /** Insère directement le prompt dans le champ sans passer par la file d'attente. */
  insertPromptImmediate(promptText, autoSubmit = false) {
    const inputEl = this.findChatInputElement();
    if (!inputEl || !promptText) return false;
    this.armMicShield(2500); this.focusWithoutScroll(inputEl);
    const prefix = inputEl.tagName === "TEXTAREA" ? (inputEl.value.trim() ? "\n\n" : "") : (inputEl.textContent.trim() ? "\n\n" : "");
    const payload = prefix + promptText;
    if (inputEl.tagName === "TEXTAREA") {
      const start = inputEl.selectionStart ?? inputEl.value.length, end = inputEl.selectionEnd ?? inputEl.value.length;
      inputEl.value = inputEl.value.slice(0, start) + payload + inputEl.value.slice(end);
      inputEl.selectionStart = inputEl.selectionEnd = inputEl.value.length;
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      if (!document.execCommand || !document.execCommand("insertText", false, payload)) inputEl.textContent = (inputEl.textContent || "") + payload;
      inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload }));
    }
    if (autoSubmit) {
      const cfg = typeof autoSubmit === "object" ? autoSubmit : {};
      this.waitAndSubmit(inputEl, cfg.minDelayMs ?? 400, cfg.maxWaitMs ?? 3500, cfg.waitForFile ?? "", cfg.expectedPrompt ?? promptText);
    }
    return true;
  }

  /** Insère un texte ou le met en file d'attente si l'utilisateur saisit un brouillon. */
  insertPrompt(promptText, autoSubmit = false) {
    const inputEl = this.findChatInputElement();
    if (!inputEl || !promptText) return false;
    if (autoSubmit && this.promptQueue?.isUserBusyTyping(inputEl)) {
      const attachment = this.attacher?.stagedAttachment || null;
      if (this.attacher) this.attacher.stagedAttachment = null;
      return this.promptQueue.enqueue({ promptText, autoSubmit, attachment });
    }
    return this.insertPromptImmediate(promptText, autoSubmit);
  }

  /** Encapsule un rapport de tests dans un bloc Markdown et l'insère dans le chat. */
  insertTestResults(textToInsert, autoSubmit = false) {
    return this.insertPrompt("Résultats des tests :\n" + this.TRIPLE_BACKTICK + "text\n" + textToInsert + "\n" + this.TRIPLE_BACKTICK + "\n", autoSubmit);
  }
}
window.GmcChatInjector = ChatInjector;
