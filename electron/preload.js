const { contextBridge, ipcRenderer } = require("electron");

// Minimal, explicitly-scoped bridge. No Node APIs or ipcRenderer internals are
// exposed to the renderer; contextIsolation stays on.
contextBridge.exposeInMainWorld("logixDesktop", {
  isDesktop: true,
  runtime: {
    getApiUrl: () => ipcRenderer.sendSync("logix:runtime:get-api-url") || "",
    setApiUrl: (value) =>
      ipcRenderer.sendSync("logix:runtime:set-api-url", value) || "",
  },
  secureStore: {
    isAvailable: () => ipcRenderer.sendSync("logix:secure:available") === true,
    getItem: (key) => {
      const value = ipcRenderer.sendSync("logix:secure:get", String(key));
      return typeof value === "string" ? value : null;
    },
    setItem: (key, value) =>
      ipcRenderer.sendSync("logix:secure:set", String(key), String(value)) === true,
    removeItem: (key) =>
      ipcRenderer.sendSync("logix:secure:remove", String(key)) === true,
  },
  app: {
    getVersion: () => ipcRenderer.sendSync("logix:app:get-version") || "",
  },
  openExternal: (url) => ipcRenderer.invoke("logix:app:open-external", String(url || "")),
  updater: {
    checkForUpdates: () => ipcRenderer.invoke("logix:updater:check"),
    quitAndInstall: () => ipcRenderer.invoke("logix:updater:install"),
    onStatus: (callback) => {
      if (typeof callback !== "function") return () => {};
      const listener = (_event, status) => callback(status);
      ipcRenderer.on("logix:updater:status", listener);
      return () => ipcRenderer.removeListener("logix:updater:status", listener);
    },
  },
});
