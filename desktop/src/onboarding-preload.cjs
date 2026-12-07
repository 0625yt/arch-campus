// API for the local first-run setup page only (src/onboarding/index.html).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archSetup", {
  platform: process.platform,
  getState: () => ipcRenderer.invoke("setup:state"),
  askMic: () => ipcRenderer.invoke("setup:ask-mic"),
  openSettings: (pane) => ipcRenderer.invoke("setup:open-settings", pane),
  testNotification: () => ipcRenderer.invoke("setup:test-notification"),
  setLoginItem: (on) => ipcRenderer.invoke("setup:login-item", on),
  finish: (next) => ipcRenderer.invoke("setup:finish", next),
});
