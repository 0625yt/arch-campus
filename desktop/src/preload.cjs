// Exposes a small, fixed API to the arch-campus web pages as window.archDesktop.
// The main process checks every call's origin, so other sites get errors only.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archDesktop", {
  version: 1,
  platform: process.platform,
  /** Features this app build has; pages check these instead of comparing versions. */
  capabilities: ["read-pdf"],
  ai: {
    status: () => ipcRenderer.invoke("ai:status"),
    login: () => ipcRenderer.invoke("ai:login"),
    run: (input) => ipcRenderer.invoke("ai:run", input),
    readPdf: (input) => ipcRenderer.invoke("ai:read-pdf", input),
    cancel: (input) => ipcRenderer.invoke("ai:cancel", input),
    openInstallGuide: () => ipcRenderer.invoke("ai:install-guide"),
  },
});
