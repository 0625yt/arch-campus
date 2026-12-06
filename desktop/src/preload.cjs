// Exposes a small, fixed API to the arch-campus web pages as window.archDesktop.
// The main process checks every call's origin, so other sites get errors only.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archDesktop", {
  version: 1,
  platform: process.platform,
  ai: {
    status: () => ipcRenderer.invoke("ai:status"),
    login: () => ipcRenderer.invoke("ai:login"),
    run: (input) => ipcRenderer.invoke("ai:run", input),
    cancel: () => ipcRenderer.invoke("ai:cancel"),
    openInstallGuide: () => ipcRenderer.invoke("ai:install-guide"),
  },
});
