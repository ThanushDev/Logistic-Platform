const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { autoUpdater } = require("electron-updater");

const DEV_SERVER_URL = process.env.LOGIX_DEV_SERVER_URL || "";
const RENDERER_INDEX = path.join(__dirname, "renderer", "index.html");

let mainWindow = null;
let secureStoreCache = null;
let settingsCache = null;
let updateCheckInFlight = false;

// ── Small JSON helpers ──────────────────────────────────────────────────────

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, value) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), "utf8");
    fs.renameSync(tmp, filePath);
    return true;
  } catch (err) {
    console.error("Failed to persist desktop data:", err?.message || err);
    return false;
  }
}

function settingsPath() {
  return path.join(app.getPath("userData"), "desktop-settings.json");
}

function secureStorePath() {
  return path.join(app.getPath("userData"), "secure-session.json");
}

// ── Session storage via Electron safeStorage ────────────────────────────────
// Values are encrypted with the OS keychain (DPAPI on Windows, Keychain on
// macOS, libsecret on Linux) and stored base64-encoded. When OS encryption is
// unavailable the renderer falls back to localStorage.

function isEncryptionAvailable() {
  try {
    return Boolean(safeStorage.isEncryptionAvailable());
  } catch {
    return false;
  }
}

function loadSecureStore() {
  if (!secureStoreCache) {
    secureStoreCache = readJsonFile(secureStorePath(), {});
  }
  return secureStoreCache;
}

function secureGetItem(key) {
  if (typeof key !== "string" || !isEncryptionAvailable()) return null;
  const encoded = loadSecureStore()[key];
  if (typeof encoded !== "string") return null;
  try {
    return safeStorage.decryptString(Buffer.from(encoded, "base64"));
  } catch {
    return null;
  }
}

function secureSetItem(key, value) {
  if (typeof key !== "string" || !isEncryptionAvailable()) return false;
  try {
    const encrypted = safeStorage
      .encryptString(String(value))
      .toString("base64");
    loadSecureStore()[key] = encrypted;
    return writeJsonFile(secureStorePath(), secureStoreCache);
  } catch {
    return false;
  }
}

function secureRemoveItem(key) {
  if (typeof key !== "string") return false;
  const store = loadSecureStore();
  if (Object.prototype.hasOwnProperty.call(store, key)) {
    delete store[key];
    writeJsonFile(secureStorePath(), store);
  }
  return true;
}

// ── Runtime API URL override ────────────────────────────────────────────────

function normalizeApiUrl(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;
  try {
    const url = new URL(candidate);
    if (!/^https?:$/.test(url.protocol)) return "";
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

function loadSettings() {
  if (!settingsCache) settingsCache = readJsonFile(settingsPath(), {});
  return settingsCache;
}

function getRuntimeApiUrl() {
  const value = loadSettings().apiUrl;
  return typeof value === "string" ? value : "";
}

function setRuntimeApiUrl(value) {
  const normalized = normalizeApiUrl(value);
  const settings = loadSettings();
  settings.apiUrl = normalized;
  writeJsonFile(settingsPath(), settings);
  return normalized;
}

// ── IPC wiring (synchronous so the renderer can read tokens during module init)
function registerIpcHandlers() {
  ipcMain.on("logix:secure:available", (event) => {
    event.returnValue = isEncryptionAvailable();
  });
  ipcMain.on("logix:secure:get", (event, key) => {
    event.returnValue = secureGetItem(key);
  });
  ipcMain.on("logix:secure:set", (event, key, value) => {
    event.returnValue = secureSetItem(key, value);
  });
  ipcMain.on("logix:secure:remove", (event, key) => {
    event.returnValue = secureRemoveItem(key);
  });

  ipcMain.on("logix:runtime:get-api-url", (event) => {
    event.returnValue = getRuntimeApiUrl();
  });
  ipcMain.on("logix:runtime:set-api-url", (event, value) => {
    event.returnValue = setRuntimeApiUrl(value);
  });

  ipcMain.on("logix:app:get-version", (event) => {
    event.returnValue = app.getVersion();
  });

  ipcMain.handle("logix:app:open-external", async (_event, url) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("logix:updater:check", async () => {
    if (!app.isPackaged) {
      sendUpdaterStatus({ status: "dev", message: "Updates are disabled in development builds." });
      return { ok: false, reason: "dev" };
    }
    if (updateCheckInFlight) return { ok: true, reason: "in-flight" };
    try {
      updateCheckInFlight = true;
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      sendUpdaterStatus({ status: "error", message: err?.message || "Update check failed" });
      return { ok: false, reason: "error" };
    } finally {
      updateCheckInFlight = false;
    }
  });

  ipcMain.handle("logix:updater:install", () => {
    if (!app.isPackaged) return false;
    try {
      autoUpdater.quitAndInstall();
      return true;
    } catch {
      return false;
    }
  });
}

// ── Auto updater (public GitHub Releases) ───────────────────────────────────

function sendUpdaterStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("logix:updater:status", {
      ...payload,
      at: new Date().toISOString(),
    });
  }
}

function initAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  if (!app.isPackaged) return;

  autoUpdater.on("checking-for-update", () => sendUpdaterStatus({ status: "checking" }));
  autoUpdater.on("update-available", (info) =>
    sendUpdaterStatus({ status: "available", version: info?.version })
  );
  autoUpdater.on("update-not-available", (info) =>
    sendUpdaterStatus({ status: "not-available", version: info?.version })
  );
  autoUpdater.on("download-progress", (progress) =>
    sendUpdaterStatus({
      status: "downloading",
      percent: Math.round(progress?.percent || 0),
    })
  );
  autoUpdater.on("update-downloaded", (info) =>
    sendUpdaterStatus({ status: "downloaded", version: info?.version })
  );
  autoUpdater.on("error", (err) =>
    sendUpdaterStatus({ status: "error", message: err?.message || "Update error" })
  );

  // Best-effort background check; failures are reported to logs only.
  autoUpdater.checkForUpdatesAndNotify().catch((err) => {
    console.warn("Update check failed:", err?.message || err);
  });
}

// ── Window + navigation hardening ───────────────────────────────────────────

function isInternalUrl(targetUrl) {
  if (typeof targetUrl !== "string" || !targetUrl) return false;
  if (DEV_SERVER_URL) {
    try {
      return new URL(targetUrl).origin === new URL(DEV_SERVER_URL).origin;
    } catch {
      return false;
    }
  }
  try {
    const target = new URL(targetUrl);
    const expected = pathToFileURL(RENDERER_INDEX);
    return (
      target.protocol === "file:" &&
      decodeURIComponent(target.pathname).toLowerCase() ===
        decodeURIComponent(expected.pathname).toLowerCase()
    );
  } catch {
    return false;
  }
}

function openExternalIfSafe(targetUrl) {
  if (typeof targetUrl === "string" && /^https?:\/\//i.test(targetUrl)) {
    shell.openExternal(targetUrl).catch(() => {});
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#0f172a",
    title: "LogiX Agency",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  const { webContents } = mainWindow;

  // Never navigate the app window away from the bundled renderer. External
  // links open in the system browser instead.
  webContents.on("will-navigate", (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });
  webContents.on("will-redirect", (event, url) => {
    if (!isInternalUrl(url)) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });
  webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfSafe(url);
    return { action: "deny" };
  });
  webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  if (DEV_SERVER_URL) {
    mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    if (!fs.existsSync(RENDERER_INDEX)) {
      dialog.showErrorBox(
        "LogiX Agency",
        "The app interface was not found. Run `npm run build:renderer` before starting the desktop app."
      );
      app.quit();
      return;
    }
    mainWindow.loadFile(RENDERER_INDEX);
  }
}

// ── App lifecycle ───────────────────────────────────────────────────────────

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerIpcHandlers();

    // The desktop app does not need camera/microphone/geolocation permissions.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
      callback(false);
    });

    createMainWindow();
    initAutoUpdater();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
