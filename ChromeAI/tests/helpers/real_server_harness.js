// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawn, spawnSync } = require("node:child_process");

const EXTENSION_DIR = path.resolve(__dirname, "..", "..");
const TOOLS_DIR = path.resolve(EXTENSION_DIR, "..");
const WATCH_CLIP_DIR = path.join(TOOLS_DIR, "watch_clipboard");

/** Résout l'exécutable Python (.venv local, parent ou système). */
function resolvePythonBin() {
  const isWin = process.platform === "win32";
  const rel = isWin ? ["Scripts", "python.exe"] : ["bin", "python"];
  for (const base of [TOOLS_DIR, path.dirname(TOOLS_DIR)]) {
    const cand = path.join(base, ".venv", ...rel);
    if (fs.existsSync(cand)) return cand;
  }
  return isWin ? "python" : "python3";
}

/** Implémente fetch via node:http sans keep-alive persistant. */
function nodeHttpFetch(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(String(urlStr));
    const bodyBuf = options.body ? Buffer.from(String(options.body), "utf8") : null;
    const hdrs = { Connection: "close", ...(options.headers || {}) };
    if (bodyBuf && !hdrs["Content-Length"] && !hdrs["content-length"]) {
      hdrs["Content-Length"] = String(bodyBuf.length);
    }
    const req = http.request(
      {
        agent: false,
        hostname: target.hostname,
        port: target.port,
        path: target.pathname + target.search,
        method: options.method || "GET",
        headers: hdrs
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          const code = res.statusCode || 500;
          resolve({
            ok: code >= 200 && code < 300,
            status: code,
            text: async () => raw,
            json: async () => JSON.parse(raw)
          });
        });
      }
    );
    req.on("error", reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}
/** Crée un DOM minimal cohérent pour l'exécution de toute l'extension. */
function buildDomStub(locObj) {
  const docListeners = {};
  const bodyChildren = [];
  const makeNode = (tag = "DIV", text = "") => ({
    nodeType: 1, tagName: String(tag).toUpperCase(), className: "",
    textContent: text, value: "", title: "", type: "", placeholder: "",
    checked: false, disabled: false, readOnly: false, isConnected: true,
    style: {}, dataset: {}, attrs: {}, children: [], childNodes: [],
    listeners: {}, parentNode: null, parentElement: null,
    nextSibling: null, previousSibling: null, scrollTop: 0, scrollHeight: 100,
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    classList: {
      set: new Set(),
      add(...cs) { cs.forEach((c) => this.set.add(c)); },
      remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
      toggle(c, f) {
        const on = f === undefined ? !this.set.has(c) : Boolean(f);
        if (on) this.set.add(c); else this.set.delete(c);
        return on;
      },
      contains(c) { return this.set.has(c); }
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    removeAttribute(k) { delete this.attrs[k]; },
    matches() { return false; }, closest() { return null; },
    contains(o) { return o === this || this.children.some((c) => c.contains?.(o)); },
    querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect: () => ({ left: 100, top: 650, width: 400, height: 40 }),
    focus() {}, blur() {}, dispatchEvent() { return true; }, click() {},
    append(...items) { items.forEach((it) => this.appendChild(it)); },
    appendChild(c) {
      if (c && typeof c === "object") {
        c.parentNode = this; c.parentElement = this;
        this.children.push(c); this.childNodes.push(c);
      }
      return c;
    },
    insertBefore(c, ref) {
      if (c && typeof c === "object") {
        c.parentNode = this; c.parentElement = this;
        const idx = this.children.indexOf(ref);
        if (idx >= 0) this.children.splice(idx, 0, c);
        else this.children.push(c);
      }
      return c;
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {
      const i = bodyChildren.indexOf(this);
      if (i >= 0) bodyChildren.splice(i, 1);
      this.isConnected = false;
    }
  });
  const body = makeNode("BODY");
  body.appendChild = (el) => {
    el.parentNode = body; el.parentElement = body; el.isConnected = true;
    bodyChildren.push(el);
    return el;
  };
  const document = {
    hidden: false, body, activeElement: null, createElement: makeNode,
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t || "") }),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener(ev, fn) {
      if (!docListeners[ev]) docListeners[ev] = [];
      docListeners[ev].push(fn);
    },
    removeEventListener() {}
  };
  const windowObj = {
    location: locObj, innerWidth: 1280, innerHeight: 800, scrollX: 0, scrollY: 0,
    scrollTo() {}, addEventListener() {}, removeEventListener() {},
    getComputedStyle: () => ({ display: "block", visibility: "visible" })
  };
  return { windowObj, document, bodyChildren, docListeners, makeNode };
}
/** Démarre un vrai StatusServer Python sur un port libre avec jeton API. */
async function startRealStatusServer(workspaceDir, apiToken = "e2e-tok-99") {
  const pyCode = [
    "import json, os, sys",
    "sys.path.insert(0, sys.argv[1])",
    "from clipboard_watcher.assembler import FileAssembler",
    "from clipboard_watcher.config import WatcherConfig",
    "from clipboard_watcher.status_server import StatusServer",
    "cfg = WatcherConfig(config_path='missing.ini')",
    "asm = FileAssembler(base_dir=sys.argv[2], config=cfg)",
    "srv = StatusServer(host='127.0.0.1', port=0, target_dir=sys.argv[2], api_token=sys.argv[3], assembler=asm)",
    "assert srv.start()",
    "print(json.dumps({'port': srv._httpd.server_address[1]}), flush=True)",
    "sys.stdin.readline()",
    "os._exit(0)"
  ].join("; ");
  const proc = spawn(resolvePythonBin(), ["-u", "-c", pyCode, WATCH_CLIP_DIR, workspaceDir, apiToken], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, PYTHONUTF8: "1", WATCH_CLIP_DIR_TEST: "1", WATCH_CLIPBOARD_AUTO_EXIT: "0" }
  });
  proc.stdin?.on?.("error", () => {});
  const port = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Timeout démarrage StatusServer")), 8000);
    proc.stdout.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const line = buf.split("\n").find((l) => l.trim().startsWith("{"));
      if (line) { clearTimeout(timer); resolve(JSON.parse(line).port); }
    });
    proc.stderr.on("data", (d) => { buf += d.toString("utf8"); });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error(`Server exit ${code}: ${buf}`)); });
  });
  const stop = async () => {
    if (proc.exitCode === null && proc.pid) {
      try { if (proc.stdin?.writable) { proc.stdin.write("stop\n"); proc.stdin.end(); } } catch (_e) {}
      await new Promise((r) => {
        const t = setTimeout(() => {
          if (process.platform === "win32") {
            try { spawnSync("taskkill", ["/F", "/T", "/PID", String(proc.pid)], { stdio: "ignore" }); } catch (_e) {}
          } else {
            try { proc.kill("SIGKILL"); } catch (_e) {}
          }
          r();
        }, 600);
        proc.once("exit", () => { clearTimeout(t); r(); });
      });
    }
    try { proc.stdin?.destroy?.(); proc.stdout?.destroy?.(); proc.stderr?.destroy?.(); } catch (_e) {}
    proc.unref?.();
  };
  return { port, apiToken, stop };
}
/** Charge manifest.json, BackgroundService et tous les scripts de l'extension. */
async function createIntegratedExtensionEnv(opts = {}) {
  const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), "gmc_e2e_ws_"));
  fs.mkdirSync(path.join(wsDir, "tools", "tests"), { recursive: true });
  fs.mkdirSync(path.join(wsDir, "ProjB", "src"), { recursive: true });
  const srv = await startRealStatusServer(wsDir, opts.apiToken || "e2e-tok-99");
  const storage = {
    watcherApiToken: srv.apiToken,
    watcherPort: srv.port,
    activeWatcherPort: srv.port,
    activeWorkspaceProject: opts.activeProject ?? "tools",
    savedTestRunner: opts.testRunner || "tools/run_tests_clip.py"
  };
  const baseUrl = `http://127.0.0.1:${srv.port}`;
  const locObj = {
    hostname: ["www", "google", "com"].join("."),
    href: `https://${["www", "google", "com"].join(".")}/search?udm=50`,
    pathname: "/search", host: ["www", "google", "com"].join(".")
  };
  const dom = buildDomStub(locObj);
  let clipboardText = "";
  const sandbox = {
    window: dom.windowObj, globalThis: {}, document: dom.document,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 }, URL,
    AbortSignal: { timeout: () => undefined },
    fetch: (u, o) => nodeHttpFetch(String(u).replace("http://127.0.0.1:18765", baseUrl), o),
    navigator: { clipboard: { writeText: async (t) => { clipboardText = String(t); } } },
    MutationObserver: class { observe() {} disconnect() {} },
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    KeyboardEvent: class { constructor(t) { this.type = t; } },
    File: class { constructor(p, n) { this.parts = p; this.name = n; } },
    DataTransfer: class { constructor() { this.files = []; this.items = { add: (f) => this.files.push(f) }; } },
    setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: (fn) => fn(), require, __dirname: EXTENSION_DIR
  };
  let bgService = null;
  sandbox.chrome = {
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
    alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
    tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
    windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
    scripting: { executeScript: async () => [], insertCSS: async () => {} },
    storage: {
      local: {
        get: (keys, cb) => {
          const res = typeof keys === "string" ? { [keys]: storage[keys] } : { ...storage };
          if (typeof cb === "function") cb(res);
          return Promise.resolve(res);
        },
        set: (obj, cb) => { Object.assign(storage, obj); if (typeof cb === "function") cb(); return Promise.resolve(); },
        remove: (k, cb) => { delete storage[k]; if (typeof cb === "function") cb(); return Promise.resolve(); }
      },
      onChanged: { addListener() {} }
    },
    runtime: {
      id: "", lastError: null,
      onInstalled: { addListener() {} }, onStartup: { addListener() {} },
      onMessage: { addListener() {} }, onConnect: { addListener() {} },
      sendMessage(msg, cb) {
        if (!bgService) { cb?.({ ok: false }); return; }
        bgService.handleMessage(msg, (reply) => cb?.(reply));
      }
    }
  };
  vm.createContext(sandbox);
  for (const bgMod of [
    "bg_native_flow.js",
    "bg_native_helper.js",
    "bg_status_helper.js",
    "bg_status_poller.js",
    "bg_route_files.js",
    "bg_route_actions.js",
    "bg_routes.js",
    "bg_lifecycle_helper.js",
    "background.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, bgMod), "utf8"), sandbox, { filename: bgMod });
  }
  sandbox.chrome.runtime.id = "e2e-ext-id";
  bgService = new sandbox.globalThis.GmcBackgroundService();
  bgService.activePort = srv.port;
  bgService.BASE_URL = baseUrl;
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf8"));
  for (const mod of manifest.content_scripts[0].js) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox, { filename: mod });
  }
  const cleanup = async () => {
    await srv.stop();
    try {
      fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    } catch (_e) {}
  };
  return {
    wsDir, baseUrl, srv, sandbox, bgService, storage, dom, resolvePythonBin,
    getClipboard: () => clipboardText,
    sendBg: (msg) => new Promise((r) => bgService.handleMessage(msg, r)),
    cleanup
  };
}

module.exports = { createIntegratedExtensionEnv, resolvePythonBin };
