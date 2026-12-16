// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Charge, met en cache, interpole et affiche les prompts externes (.md). */
class PromptTemplatesManager {
  /** Initialise le gestionnaire de consignes externes et le menu DOM. */
  constructor(sendBgMessage = null, onNotifyMissing = null) {
    this.sendBgMessage = sendBgMessage;
    this.onNotifyMissing = onNotifyMissing;
    this.templates = new Map();
    this.syncPromise = null;
    this.menuEl = null;
    this._loadLocalDefaults();
    if (this.templates.size === 0 && typeof sendBgMessage === "function") {
      this.syncFromServer();
    }
  }

  /** Charge les fichiers prompts/*.md locaux si fs est disponible (tests). */
  _loadLocalDefaults() {
    if (typeof require !== "function" || typeof __dirname !== "string") return;
    try {
      const fs = require("fs");
      const path = require("path");
      const dir = path.join(__dirname, "prompts");
      if (!fs.existsSync(dir)) return;
      for (const fn of fs.readdirSync(dir).sort()) {
        if (!fn.endsWith(".md")) continue;
        const lines = fs.readFileSync(path.join(dir, fn), "utf8").split("\n");
        const stem = fn.replace(/\.md$/, "");
        const title = lines[0]?.startsWith("# ")
          ? lines[0].slice(2).trim()
          : stem;
        const content = (lines[0]?.startsWith("# ") ? lines.slice(1) : lines)
          .join("\n").trim();
        const kind = /^\d{2}_/.test(stem) ? "manual" : "auto";
        this.templates.set(stem, { id: stem, kind, label: title, content });
      }
    } catch (_err) {}
  }

  /** Normalise le stockage interne (Map ou tableau) et cherche une entrée. */
  _lookupTemplate(templateId) {
    if (Array.isArray(this.templates)) {
      const map = new Map();
      for (const it of this.templates) {
        if (it?.id) map.set(it.id, it);
      }
      this.templates = map;
    }
    return this.templates instanceof Map ? this.templates.get(templateId) : null;
  }

  /** Synchronise les fichiers de prompts depuis le serveur local. */
  syncFromServer(project = "", onDone = () => {}) {
    if (typeof this.sendBgMessage !== "function") {
      onDone(this.templates);
      return;
    }
    if (this.syncPromise) {
      this.syncPromise.then(() => onDone(this.templates));
      return;
    }
    const msg = project
      ? { type: "GET_PROMPT_TEMPLATES", project }
      : { type: "GET_PROMPT_TEMPLATES" };
    this.syncPromise = new Promise((resolve) => {
      this.sendBgMessage(msg, (res) => {
        if (res?.ok && Array.isArray(res.templates)) {
          const nextMap = new Map();
          for (const item of res.templates) {
            if (item?.id) nextMap.set(item.id, item);
          }
          this.templates = nextMap;
        }
        resolve(this.templates);
      });
    }).finally(() => {
      this.syncPromise = null;
    });
    this.syncPromise.then(() => onDone(this.templates));
  }

  /** Retourne la liste ordonnée des consignes manuelles du menu. */
  getManualTemplates() {
    if (Array.isArray(this.templates)) {
      return this.templates.filter((it) => it && it.kind === "manual");
    }
    return Array.from(this.templates.values()).filter(
      (item) => item && item.kind === "manual"
    );
  }

  /** Interpole les variables {cle} dans un modèle de texte. */
  interpolate(templateText, vars = {}) {
    return String(templateText || "").replace(
      /\{([a-zA-Z0-9_]+)\}/g,
      (_match, key) => (vars[key] !== undefined ? String(vars[key]) : "")
    );
  }

  /** Affiche une alerte explicite si un fichier .md attendu est absent. */
  notifyMissingTemplate(templateId) {
    const filename = `${templateId}.md`;
    const msg = `Fichier de prompt manquant : ChromeAI/prompts/${filename}`;
    if (typeof this.onNotifyMissing === "function") {
      this.onNotifyMissing(msg, filename);
    }
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    document.querySelector?.(".gmc-missing-prompt-panel")?.remove?.();
    const box = document.createElement("div");
    box.className = "gmc-git-panel gmc-missing-prompt-panel";
    box.textContent = msg;
    document.body.appendChild(box);
  }

  /** Retourne le contenu interpolé d'un prompt externe ou null si absent. */
  render(templateId, vars = {}, silentMissing = false) {
    const entry = this._lookupTemplate(templateId);
    if (!entry || !String(entry.content || "").trim()) {
      if (!silentMissing) this.notifyMissingTemplate(templateId);
      return null;
    }
    return this.interpolate(entry.content, vars).trim();
  }

  /** Alias explicite retournant '' si le fichier .md est absent. */
  renderOrAlert(templateId, vars = {}) {
    return this.render(templateId, vars, false) || "";
  }

  /** Ferme et retire le menu déroulant des consignes rapides. */
  closeMenu() {
    if (this.menuEl) {
      this.menuEl.remove?.();
      this.menuEl = null;
    }
  }

  /** Ouvre ou ferme le menu des consignes manuelles près du bouton ancre. */
  toggleMenu(anchorEl, chatInjector) {
    if (this.menuEl) {
      this.closeMenu();
      return;
    }
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    const items = this.getManualTemplates();
    if (items.length === 0 && typeof this.sendBgMessage === "function") {
      this.syncFromServer("", () => {
        if (!this.menuEl) this.toggleMenu(anchorEl, chatInjector);
      });
      return;
    }
    const menu = document.createElement("div");
    menu.className = "gmc-consignes-menu";
    for (const tpl of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gmc-consignes-item";
      btn.textContent = tpl.label || tpl.id;
      btn.addEventListener("click", (ev) => {
        ev?.stopPropagation?.();
        this.closeMenu();
        chatInjector?.insertPrompt?.(this.interpolate(tpl.content), false);
      });
      menu.appendChild(btn);
    }
    const rect = anchorEl?.getBoundingClientRect?.();
    if (rect && menu.style) {
      menu.style.left = `${Math.max(8, Math.round(rect.left || 16))}px`;
      menu.style.bottom = `${Math.max(48, Math.round((window.innerHeight || 800) - (rect.top || 600) + 6))}px`;
    }
    document.body.appendChild(menu);
    this.menuEl = menu;
  }
}
window.GmcPromptTemplatesManager = PromptTemplatesManager;
