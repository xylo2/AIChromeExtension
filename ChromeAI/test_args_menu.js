// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Fenêtre flottante déplaçable affichant les arguments CLI découverts du script de tests
 * (cases à cocher pour les booléens, liste cochable pour failed_tests et champs texte).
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

  /** Analyse une valeur JSON ou liste de tests KO et retourne un tableau nettoyé. */
  parseFailedTestsList(rawVal) {
    if (Array.isArray(rawVal)) return rawVal.map((x) => String(x || "").trim()).filter(Boolean);
    const trimmed = String(rawVal || "").trim();
    if (!trimmed.startsWith("[")) return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed.map((x) => String(x || "").trim()).filter(Boolean) : [];
    } catch (_err) {
      return [];
    }
  }

  /** Extrait un libellé court lisible depuis un identifiant unittest complet. */
  formatTestDisplayName(fullId) {
    const clean = String(fullId || "").trim();
    const m = clean.match(/^([^\s(]+)\s*\(([^)]+)\)$/);
    if (!m) return clean;
    const modShort = m.at(2).split(".").slice(-2).join(".");
    return `${m.at(1)} (${modShort})`;
  }

  /** Indique si l'option correspond au verrou obligatoire --no-clipboard. */
  isLockedNoClipboardSpec(spec) {
    const flags = Array.isArray(spec?.flags) ? spec.flags : [spec?.flag];
    return spec?.name === "no_clipboard" || flags.includes("--no-clipboard");
  }
  /** Construit le tableau plat d'arguments CLI à partir de l'état des contrôles. */
  collectSelectedArgs() {
    const argv = [];
    for (const item of this.controls) {
      const { spec, inputEl, failedCheckboxes } = item;
      if (Array.isArray(failedCheckboxes)) {
        const chosen = failedCheckboxes.filter((c) => c.checked).map((c) => c.value);
        const extraRaw = String(inputEl?.value || "").trim();
        if (extraRaw) {
          const extraParsed = this.parseFailedTestsList(extraRaw);
          if (extraParsed.length > 0) chosen.push(...extraParsed);
          else chosen.push(...extraRaw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean));
        }
        if (chosen.length > 0 && spec.flag) argv.push(spec.flag, JSON.stringify(chosen));
        continue;
      }
      if (this.isLockedNoClipboardSpec(spec)) {
        argv.push(spec.flag || "--no-clipboard");
        continue;
      }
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
      if (item.isTransient || Array.isArray(item.failedCheckboxes) || this.isLockedNoClipboardSpec(item.spec)) continue;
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
  /** Construit le contrôle spécialisé failed_tests (cases précochées + champ libre). */
  buildFailedTestsControl(spec, failedList, isTransient) {
    const box = document.createElement("div");
    box.className = "gmc-git-item-row";
    box.style.flexDirection = "column";
    box.style.alignItems = "stretch";
    const top = document.createElement("span");
    top.className = "gmc-git-item-path";
    const lbl = (spec.flags || [spec.flag || spec.name]).filter(Boolean).join(", ");
    top.textContent = spec.help ? `${lbl} — ${spec.help}` : lbl;
    box.appendChild(top);
    const checkboxes = [];
    for (const testId of failedList) {
      const subRow = document.createElement("label");
      subRow.className = "gmc-git-item-row";
      subRow.style.padding = "3px 6px";
      subRow.title = testId;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.value = testId;
      const nameSpan = document.createElement("span");
      nameSpan.className = "gmc-git-item-path";
      nameSpan.textContent = this.formatTestDisplayName(testId);
      subRow.append(cb, nameSpan);
      box.appendChild(subRow);
      checkboxes.push(cb);
    }
    const extraInput = document.createElement("input");
    extraInput.type = "text";
    extraInput.value = "";
    extraInput.placeholder = "Ajouter d'autres tests (ex: test_nom)...";
    box.appendChild(extraInput);
    this.controls.push({ spec, inputEl: extraInput, failedCheckboxes: checkboxes, isTransient });
    return box;
  }

  /** Construit une ligne de contrôle (case à cocher booléenne, failed_tests ou champ valeur). */
  buildOptionRow(spec, savedMap, overridesMap = {}) {
    const hasOverride = overridesMap && Object.prototype.hasOwnProperty.call(overridesMap, spec.name);
    const hasSaved = savedMap && Object.prototype.hasOwnProperty.call(savedMap, spec.name);
    const rawVal = hasOverride ? overridesMap[spec.name] : (hasSaved ? savedMap[spec.name] : spec.default);
    if (spec.name === "failed_tests") {
      const failedList = this.parseFailedTestsList(rawVal);
      if (failedList.length > 0) return this.buildFailedTestsControl(spec, failedList, hasOverride);
    }
    const isLockedNoClip = this.isLockedNoClipboardSpec(spec);
    const row = document.createElement("label");
    row.className = "gmc-git-item-row";
    row.style.flexDirection = (spec.kind === "bool" || isLockedNoClip) ? "row" : "column";
    row.style.alignItems = (spec.kind === "bool" || isLockedNoClip) ? "center" : "stretch";
    const inputEl = document.createElement("input");
    if (spec.kind === "bool" || isLockedNoClip) {
      inputEl.type = "checkbox";
      inputEl.checked = isLockedNoClip ? true : (hasOverride ? Boolean(overridesMap[spec.name]) : (hasSaved ? Boolean(savedMap[spec.name]) : Boolean(spec.default)));
      if (isLockedNoClip) {
        inputEl.disabled = true;
        row.title = "Option obligatoire depuis le navigateur (évite d'écraser le presse-papiers)";
      }
      const code = document.createElement("span");
      code.className = "gmc-git-status-code";
      code.textContent = (spec.flags || [spec.flag]).filter(Boolean).join(", ");
      const desc = document.createElement("span");
      desc.className = "gmc-git-item-path";
      const baseHelp = spec.help || spec.name;
      desc.textContent = isLockedNoClip ? `${baseHelp} (obligatoire navigateur)` : baseHelp;
      row.append(inputEl, code, desc);
    } else {
      inputEl.type = "text";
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
  applyAdaptiveHeight(panel, listEl, specs, overridesMap = {}) {
    const viewH = (typeof window !== "undefined" && Number(window.innerHeight) > 0)
      ? Number(window.innerHeight) : 800;
    const maxAvail = Math.max(240, viewH - 96);
    const failedCount = this.parseFailedTestsList(overridesMap?.failed_tests).length;
    const estimatedRowsPx = specs.reduce((acc, s) => acc + (s.kind === "bool" ? 34 : 58), 0) + (failedCount * 30);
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
    this.applyAdaptiveHeight(panel, list, specs, overridesMap);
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
