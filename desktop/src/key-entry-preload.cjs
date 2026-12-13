// API for the local Gemini key-entry window only (src/key-entry/index.html).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archKeyEntry", {
  save: (key) =>
    ipcRenderer.invoke("key-entry:save", typeof key === "string" ? key.slice(0, 200) : ""),
  cancel: () => ipcRenderer.invoke("key-entry:cancel"),
});
