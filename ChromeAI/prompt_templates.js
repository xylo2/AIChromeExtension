// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Registre des prompts auto et consignes rapides (prompts/*.md)
 * sans texte de repli en dur : alerte l'utilisateur si un .md est absent.
 */
class PromptTemplatesManager {
  /** Initialise le registre vide et l'état du menu contextuel. */
  constructor(sendBgMessage = null) {
    this.sendBgMessage = sendBgMessage;
    this.menuEl = null;
    this.templates = [];
    this.activeProject = "";
  }

  /** Charge un fichier prompts/<id>.md localement en contexte Node/test. */
  loadLocalNodeTemplate(id) {
    if (typeof require !== "function" || typeof __dirname === "undefined") {
      return null;
    }
    try {
      const fs = require("node:fs");
      const path = require("node:path");
      const baseDir = path.basename(__dirname) === "tests"
        ? path.resolve(__dirname, "..")
        : __dirname;
      const mdPath = path.join(baseDir, "prompts", `${id}.md`);
      if (!fs.existsSync(mdPath)) return null;
      const lines = fs.readFileSync(mdPath, "utf8").split("\n");
      const label = lines.at(0)?.replace(/^#+\s*/, "").trim() || id;
      const content = lines.slice(1).join("\n").trim();
      if (!content) return null;
      const tpl = {
        id,
        kind: /^\d/.test(id) ? "manual" : "auto",
        label,
        filename: `${id}.md`,
        content
      };
      this.templates.push(tpl);
      return tpl;
    } catch (_err) {
      return null;
    }
  }

  /** Synchronise les fichiers prompts/ depuis watch_clipboard. */
  syncFromServer(project = "", onDone = null) {
    this.activeProject = String(project || "").trim();
    if (typeof this.sendBgMessage !== "function") return;
    const msg = { type: "GET_PROMPT_TEMPLATES", project: this.activeProject };
    this.sendBgMessage(msg, (res) => {
      if (res?.ok && Array.isArray(res.templates)) {
        const valid = [];
        for (const item of res.templates) {
          if (item?.id && item?.content) valid.push(item);
        }
        this.templates = valid;
      }
      if (typeof onDone === "function") onDone(this.templates);
    });
  }
  /** Affiche une alerte explicite demandant de créer le fichier .md. */
  showMissingTemplateAlert(id) {
    const cleanId = String(id || "template").trim();
    const relHint = this.activeProject
      ? `${this.activeProject}/prompts/${cleanId}.md (ou ChromeAI/prompts/${cleanId}.md)`
      : `ChromeAI/prompts/${cleanId}.md`;
    const msg = `Fichier de prompt manquant : ${relHint}\n`
      + "Crée ce fichier .md manuellement (avec un titre '# ...' en 1re ligne) "
      + "puis recharge l'extension.";
    if (typeof document === "undefined" || !document.body?.appendChild) {
      return msg;
    }
    document.querySelector?.(".gmc-missing-prompt-panel")?.remove?.();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-missing-prompt-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    header.textContent = "⚠️ Fichier de prompt .md manquant";
    const body = document.createElement("div");
    body.className = "gmc-git-panel-list";
    const row = document.createElement("div");
    row.className = "gmc-git-item-row";
    row.textContent = msg;
    body.appendChild(row);
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      panel.remove();
    });
    actions.appendChild(closeBtn);
    panel.append(header, body, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "missing_prompt_panel");
    return msg;
  }

  /** Retourne le texte interpolé du modèle id ou alerte s'il est absent. */
  renderOrAlert(id, vars = {}) {
    const text = this.render(id, vars);
    if (!text) this.showMissingTemplateAlert(id);
    return text;
  }

  /** Retourne le texte interpolé du modèle id avec les variables fournies. */
  render(id, vars = {}) {
    const found = this.templates.find((t) => t.id === id)
      || this.loadLocalNodeTemplate(id);
    if (!found) return "";
    return String(found.content || "").replace(
      /\{([a-zA-Z0-9_]+)\}/g,
      (match, key) => (
        Object.prototype.hasOwnProperty.call(vars, key)
          ? String(vars[key] ?? "")
          : match
      )
    );
  }

  /** Retourne uniquement les consignes manuelles du menu Consignes. */
  getManualTemplates() {
    return this.templates.filter((t) => t.kind !== "auto");
  }

  /** Ferme le menu déroulant des consignes s'il est ouvert. */
  closeMenu() {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
    }
  }

  /** Positionne le menu contextuel sombre juste au-dessus du bouton. */
  positionMenu(menu, anchorBtn) {
    const rect = anchorBtn?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    const viewW = typeof window !== "undefined" ? (window.innerWidth || 0) : 0;
    if (rect && rect.height > 0 && viewH > 0) {
      menu.style.bottom = Math.max(12, Math.round(viewH - rect.top + 6)) + "px";
      menu.style.left = Math.max(8, Math.min(viewW - 260, Math.round(rect.left))) + "px";
    }
  }

  /** Ouvre ou ferme le menu sombre Consignes et insère sans envoyer. */
  toggleMenu(anchorBtn, chatInjector) {
    if (this.menuEl) {
      this.closeMenu();
      return;
    }
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    const menu = document.createElement("div");
    menu.className = "gmc-consignes-menu";
    const items = this.getManualTemplates();
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gmc-consignes-empty";
      empty.textContent = "Aucune consigne .md chargée (vérifier prompts/).";
      menu.appendChild(empty);
    } else {
      for (const item of items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gmc-consignes-item";
        btn.textContent = item.label || item.id;
        btn.title = item.filename ? `Source : prompts/${item.filename}` : "";
        btn.addEventListener("click", (e) => {
          e?.stopPropagation?.();
          this.closeMenu();
          chatInjector?.insertPrompt?.(item.content, false);
        });
        menu.appendChild(btn);
      }
    }
    document.body.appendChild(menu);
    this.positionMenu(menu, anchorBtn);
    this.menuEl = menu;
  }
}
window.GmcPromptTemplatesManager = PromptTemplatesManager;
