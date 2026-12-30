// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const bg = require("../background.js");
const popup = require("../popup.js");

test("ChromeAI-Assistant : résolution des URLs /webhp et cas limites", () => {
  const gCom = ["www", "google", "com"].join(".");
  const gFr = ["www", "google", "fr"].join(".");
  assert.equal(
    bg.resolveWebhpRedirectUrl("https://" + gCom + "/webhp?source=ig&hl=fr&rlz="),
    "https://" + gCom + "/search?udm=50&hl=fr"
  );
  assert.equal(
    bg.resolveWebhpRedirectUrl("https://" + gFr + "/webhp"),
    "https://" + gFr + "/search?udm=50"
  );
  assert.equal(bg.resolveWebhpRedirectUrl("https://" + gCom + "/search?q=a"), null);
  assert.equal(bg.resolveWebhpRedirectUrl("https://example.com"), null);
  assert.equal(bg.resolveWebhpRedirectUrl("not-a-valid-url"), null);
  assert.equal(bg.resolveWebhpRedirectUrl(""), null);
});

test("ChromeAI-Assistant : cycle de vie background et nettoyage DOM", async () => {
  const updatedUrls = [];
  const registered = [];
  const executed = [];
  let enabledState = true;
  const removedNodes = [];
  const toggledClasses = [];

  global.window = { __gmcAssistantInit: true };
  global.document = {
    querySelectorAll: (sel) => [
      {
        remove: () => removedNodes.push(sel),
        classList: {
          remove: (...cls) => toggledClasses.push(...cls),
        },
      },
    ],
  };
  global.chrome = {
    storage: {
      local: {
        get: (_k, cb) => cb({ gmcAssistantEnabled: enabledState }),
        set: () => {},
      },
    },
    tabs: {
      query: async () => [{ id: 10 }, { id: null }],
      update: (tabId, props) => updatedUrls.push({ tabId, ...props }),
    },
    scripting: {
      unregisterContentScripts: async () => {},
      registerContentScripts: async (arr) => registered.push(...arr),
      executeScript: async (arg) => {
        executed.push(arg);
        if (typeof arg.func === "function") arg.func();
      },
      insertCSS: async (arg) => executed.push(arg),
    },
  };
  const gHost = ["www", "google", "com"].join(".");
  const webhpUrl = "https://" + gHost + "/webhp?hl=en";
  bg.handleTabUpdated(15, { url: webhpUrl }, { id: 15, url: webhpUrl });
  assert.equal(updatedUrls.length, 1);
  assert.equal(updatedUrls[0].url, "https://" + gHost + "/search?udm=50&hl=en");

  await bg.registerDynamicScripts();
  assert.equal(registered.length, 1);

  await bg.syncExistingTabs();
  assert.equal(removedNodes.length, 1);
  assert.ok(toggledClasses.includes("gmc-assistant-collapsed"));
  assert.equal(executed.length, 3);

  enabledState = false;
  bg.handleTabUpdated(15, { url: webhpUrl }, { id: 15, url: webhpUrl });
  assert.equal(updatedUrls.length, 1);
  await bg.syncExistingTabs();
  assert.equal(executed.length, 4);

  delete global.chrome;
  delete global.window;
  delete global.document;
});

test("ChromeAI-Assistant : ouverture Google AI Mode et bascule popup", () => {
  const gHost = ["www", "google", "com"].join(".");
  assert.equal(popup.getGoogleAiModeUrl(), "https://" + gHost + "/search?udm=50");

  const createdTabs = [];
  const listeners = {};
  let storedVal = true;
  const toggleBtn = {
    textContent: "",
    addEventListener: (_ev, fn) => { listeners.toggle = fn; },
  };
  const openAiBtn = {
    addEventListener: (_ev, fn) => { listeners.open = fn; },
  };
  global.document = {
    getElementById: (id) => (id === "toggleBtn" ? toggleBtn : openAiBtn),
  };
  global.chrome = {
    tabs: { create: (arg) => createdTabs.push(arg) },
    storage: {
      local: {
        get: (_k, cb) => cb({ gmcAssistantEnabled: storedVal }),
        set: (obj, cb) => {
          storedVal = obj.gmcAssistantEnabled;
          cb?.();
        },
      },
    },
  };
  popup.initAssistantPopup();
  assert.equal(toggleBtn.textContent, "Extension activée");
  listeners.open();
  assert.equal(createdTabs[0].url, "https://" + gHost + "/search?udm=50");
  listeners.toggle();
  assert.equal(toggleBtn.textContent, "Extension désactivée");
  assert.equal(storedVal, false);

  delete global.chrome;
  delete global.document;
});
