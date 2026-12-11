// Exposes a small, fixed API to the arch-campus web pages as window.archDesktop.
// The main process checks every call's origin, so other sites get errors only.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archDesktop", {
  version: 1,
  platform: process.platform,
  ai: {
    // Which AIs this app can run. Older apps have no list and run Claude only.
    providers: ["claude", "codex", "gemini"],
    status: (provider) => ipcRenderer.invoke("ai:status", { provider }),
    login: (provider) => ipcRenderer.invoke("ai:login", { provider }),
    run: (input) => ipcRenderer.invoke("ai:run", input),
    cancel: () => ipcRenderer.invoke("ai:cancel"),
    openInstallGuide: (provider) => ipcRenderer.invoke("ai:install-guide", { provider }),
    setGeminiKey: (key) => ipcRenderer.invoke("ai:gemini-key-set", { key }),
    clearGeminiKey: () => ipcRenderer.invoke("ai:gemini-key-clear"),
  },
});
