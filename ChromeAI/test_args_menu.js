// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Fenêtre flottante déplaçable affichant les arguments CLI découverts du script de tests
 * (cases à cocher pour les booléens, champs texte pour les options à valeur).
 */
class TestArgsMenuManager {
  /** Initialise l'état de la fenêtre et des contrôles enregistrés. */
  constructor() {
    this.menuEl = null;
    this.controls = [];
  }

  /** Ferme et détruit la fenêtre d'arguments sur action explicite de l'utilisateur. */
  close() {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
      this.controls = [];
    }
  }

  /** Construit le tableau plat d'arguments CLI à partir de l'état des contrôles. */
  collectSelectedArgs() {
    const argv = [];
    for (const item of this.controls) {
      const { spec, inputEl } = item;
      if (spec.kind === "bool") {
        if (inputEl.checked && spec.flag) argv.push(spec.flag);
        continue;
      }
      const val = String(inputEl.value || "").trim();
      if (!val || (spec.default === "<auto>" && val === "<auto>")) continue;
      if (spec.positional) argv.push(val);
      else if (spec.flag) argv.push(spec.flag, val);
    }
    return argv;
  }

  /** Mémorise les choix utilisateur par script dans chrome.storage.local (hors options KO). */
  saveChoices(scriptName) {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return;
    const key = String(scriptName || "default");
    const snapshot = {};
    for (const item of this.controls) {
      if (item.isTransient) continue;
      snapshot[item.spec.name] = item.spec.kind === "bool"
        ? Boolean(item.inputEl.checked)
        : String(item.inputEl.value || "");
    }
    chrome.storage.local.get("gmcTestRunnerArgValues", (res) => {
      const all = res?.gmcTestRunnerArgValues && typeof res.gmcTestRunnerArgValues === "object"
        ? { ...res.gmcTestRunnerArgValues } : {};
      all[key] = snapshot;
      chrome.storage.local.set?.({ gmcTestRunnerArgValues: all });
    });
  }
  /** Construit une ligne de contrôle (case à cocher booléenne ou champ valeur). */
  buildOptionRow(spec, savedMap, overridesMap = {}) {
    const row = document.createElement("label");
    row.className = "gmc-git-item-row";
    row.style.flexDirection = spec.kind === "bool" ? "row" : "column";
    row.style.alignItems = spec.kind === "bool" ? "center" : "stretch";
    const inputEl = document.createElement("input");
    const hasOverride = overridesMap && Object.prototype.hasOwnProperty.call(overridesMap, spec.name);
    const hasSaved = savedMap && Object.prototype.hasOwnProperty.call(savedMap, spec.name);
    if (spec.kind === "bool") {
      inputEl.type = "checkbox";
      inputEl.checked = hasOverride ? Boolean(overridesMap[spec.name]) : (hasSaved ? Boolean(savedMap[spec.name]) : Boolean(spec.default));
      const code = document.createElement("span");
      code.className = "gmc-git-status-code";
      code.textContent = (spec.flags || [spec.flag]).filter(Boolean).join(", ");
      const desc = document.createElement("span");
      desc.className = "gmc-git-item-path";
      desc.textContent = spec.help || spec.name;
      row.append(inputEl, code, desc);
    } else {
      inputEl.type = "text";
      const rawVal = hasOverride ? overridesMap[spec.name] : (hasSaved ? savedMap[spec.name] : spec.default);
      inputEl.value = rawVal === null || rawVal === undefined ? "" : String(rawVal);
      inputEl.placeholder = spec.help || spec.name;
      const top = document.createElement("span");
      top.className = "gmc-git-item-path";
      const lbl = (spec.flags || [spec.flag || spec.name]).filter(Boolean).join(", ");
      top.textContent = spec.help ? `${lbl} — ${spec.help}` : lbl;
      row.append(top, inputEl);
    }
    this.controls.push({ spec, inputEl, isTransient: hasOverride });
    return row;
  }

  /** Ajuste la hauteur maximale de la popin selon l'écran et le nombre d'options. */
  applyAdaptiveHeight(panel, listEl, specs) {
    const viewH = (typeof window !== "undefined" && Number(window.innerHeight) > 0)
      ? Number(window.innerHeight) : 800;
    const maxAvail = Math.max(240, viewH - 96);
    const estimatedRowsPx = specs.reduce((acc, s) => acc + (s.kind === "bool" ? 34 : 58), 0);
    const idealHeight = Math.min(maxAvail, Math.max(190, estimatedRowsPx + 105));
    panel.style.maxHeight = `${idealHeight}px`;
    listEl.style.maxHeight = `${Math.max(110, idealHeight - 92)}px`;
  }

  /** Affiche la liste déplaçable des options du script et ferme au lancement. */
  open(scriptName, argSpecs, savedMap, onStart, projectName = "", overridesMap = {}) {
    this.close();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-args-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge ? window.GmcPanelDragHelper.formatProjectBadge(projectName) : ` [${String(projectName || "").trim() || "."}]`;
    header.textContent = `🧪 Options de ${scriptName || "tests"}${projBadge}`;
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const specs = Array.isArray(argSpecs) ? argSpecs : [];
    if (specs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gmc-git-item-row";
      empty.textContent = "Aucun paramètre CLI supplémentaire détecté.";
      list.appendChild(empty);
    } else {
      for (const spec of specs) list.appendChild(this.buildOptionRow(spec, savedMap, overridesMap));
    }
    this.applyAdaptiveHeight(panel, list, specs);
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); this.close(); });
    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "gmc-git-btn-validate";
    startBtn.textContent = "▶️ Lancer les tests et fermer";
    startBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const chosen = this.collectSelectedArgs();
      this.saveChoices(scriptName);
      this.close();
      onStart(chosen);
    });
    actions.append(closeBtn, startBtn);
    panel.append(header, list, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "test_args_menu");
    this.menuEl = panel;
  }
}
window.GmcTestArgsMenuManager = TestArgsMenuManager;
