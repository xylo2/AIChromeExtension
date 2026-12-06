// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Registre des prompts auto et consignes rapides (prompts/*.md)
 * avec synchronisation via watch_clipboard et menu ⚡ Consignes ▾.
 */
class PromptTemplatesManager {
  /** Initialise les modèles de repli et l'état du menu contextuel. */
  constructor(sendBgMessage = null) {
    this.sendBgMessage = sendBgMessage;
    this.menuEl = null;
    this.templates = this.buildFallbackTemplates();
  }

  /** Retourne les modèles de repli concis utilisés avant synchronisation. */
  buildFallbackTemplates() {
    const bt = String.fromCharCode(96);
    const ticks = bt.repeat(3);
    return [
      { id: "fix_syntax", kind: "auto", label: "⚡ Auto-fix syntaxe", content: `Erreur de syntaxe dans ${bt}{file}${bt} ({message}) :\n${ticks}text\n{snippet}\n${ticks}\nRedonne le fichier complet en blocs <= 65 lignes.` },
      { id: "fix_truncation", kind: "auto", label: "✂️ Auto-fix troncature", content: `Troncature bloquée dans ${bt}{file}${bt} ({message}) :\n${ticks}text\n{snippet}\n${ticks}\nRedonne le code INTÉGRAL (1/N à N/N, <= 65 lignes/bloc) sans ellipse.` },
      { id: "git_verify", kind: "auto", label: "💬 Vérifier diff + Commit", content: `Analyse le diff joint dans ${bt}{filename}${bt} ({count} fichier(s)). Si anomalie : corrige sans commit ; sinon confirme que tout va bien et génère uniquement ${bt}=== COMMIT_MESSAGE ===${bt} en français.` },
      { id: "git_diff_only", kind: "auto", label: "📤 Diff seul", content: `Voici le diff complet joint dans ${bt}{filename}${bt} ({count} fichier(s)) pour contexte (sans message de commit).` },
      { id: "git_commit_only", kind: "auto", label: "📝 Message de commit seul", content: `Génère uniquement le bloc ${bt}=== COMMIT_MESSAGE ===${bt} en français pour les modifications vérifiées ci-dessus.` },
      { id: "01_format_file_part", kind: "manual", label: "📐 Format FILE_PART (≤ 65l)", content: `Respecte ${bt}INSTRUCTIONS_IA.md${bt} : balise ${bt}=== FILE: ... ===${bt} ou ${bt}=== FILE_PART: ... | k/N ===${bt}, <= 65 lignes/bloc, <= 88 car./ligne, 2-3 blocs max/réponse, code intégral sans ellipse.` },
      { id: "02_audit_git_diff", kind: "manual", label: "🔍 Audit strict git diff", content: `Contrôle le ${bt}git diff${bt} : 1) exhaustivité GIT STATUS, 2) aucune suppression accidentelle, 3) compatibilité Windows/Linux, 4) plafonds <= 250l/fichier et <= 35l/fonction.` },
      { id: "03_micro_decision_specs", kind: "manual", label: "⚖️ Micro-décision specs", content: `Applique le protocole ${bt}INSTRUCTIONS_IA.md${bt} : une seule micro-décision à la fois avec options nommées (A, B...), avantages/limites et option recommandée.` }
    ];
  }

  /** Synchronise les fichiers prompts/ depuis watch_clipboard. */
  syncFromServer(project = "", onDone = null) {
    if (typeof this.sendBgMessage !== "function") return;
    this.sendBgMessage({ type: "GET_PROMPT_TEMPLATES", project: String(project || "").trim() }, (res) => {
      if (res?.ok && Array.isArray(res.templates)) {
        const merged = new Map(this.buildFallbackTemplates().map((t) => [t.id, t]));
        for (const item of res.templates) {
          if (item?.id && item?.content) merged.set(String(item.id), item);
        }
        this.templates = Array.from(merged.values());
      }
      if (typeof onDone === "function") onDone(this.templates);
    });
  }
  /** Retourne le texte interpolé du modèle id avec les variables fournies. */
  render(id, vars = {}) {
    const found = this.templates.find((t) => t.id === id);
    if (!found) return "";
    return String(found.content || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => (
      Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key] ?? "") : match
    ));
  }

  /** Retourne uniquement les consignes manuelles destinées au menu ⚡ Consignes ▾. */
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

  /** Positionne le menu contextuel sombre juste au-dessus du bouton déclencheur. */
  positionMenu(menu, anchorBtn) {
    const rect = anchorBtn?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    const viewW = typeof window !== "undefined" ? (window.innerWidth || 0) : 0;
    if (rect && rect.height > 0 && viewH > 0) {
      menu.style.bottom = Math.max(12, Math.round(viewH - rect.top + 6)) + "px";
      menu.style.left = Math.max(8, Math.min(viewW - 260, Math.round(rect.left))) + "px";
    }
  }

  /** Ouvre ou ferme le menu sombre ⚡ Consignes ▾ et insère le texte sans l'envoyer. */
  toggleMenu(anchorBtn, chatInjector) {
    if (this.menuEl) { this.closeMenu(); return; }
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    const menu = document.createElement("div");
    menu.className = "gmc-consignes-menu";
    const items = this.getManualTemplates();
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gmc-consignes-empty";
      empty.textContent = "Aucune consigne disponible.";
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
