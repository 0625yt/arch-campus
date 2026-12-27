// Exposes a small, fixed API to the arch-campus web pages as window.archDesktop.
// The main process checks every call's origin, so other sites get errors only.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("archDesktop", {
  version: 1,
  platform: process.platform,
  // Features added after version 1. Older apps have no list.
  capabilities: ["generate", "read-pdf"],
  ai: {
    // Which AIs this app can run. Older apps have no list and run Claude only.
    providers: ["claude", "codex", "gemini"],
    status: (provider) => ipcRenderer.invoke("ai:status", { provider }),
    login: (provider) => ipcRenderer.invoke("ai:login", { provider }),
    // Copy only the fields we use, so nothing large or unexpected crosses over.
    run: (input) =>
      ipcRenderer.invoke("ai:run", {
        provider: input?.provider,
        task: input?.task,
        material: typeof input?.material === "string" ? input.material.slice(0, 200_000) : "",
        question: typeof input?.question === "string" ? input.question.slice(0, 4_000) : "",
      }),
    // Runs a complete prompt the page built; the extra character lets main see it was too long.
    generate: (input) =>
      ipcRenderer.invoke("ai:generate", {
        provider: input?.provider,
        tier: input?.tier === "light" ? "light" : "standard",
        json: input?.json === true,
        prompt: typeof input?.prompt === "string" ? input.prompt.slice(0, 200_001) : "",
      }),
    // Reads JPEG page images of one PDF with the student's Claude; main checks count and size.
    readPdf: (input) =>
      ipcRenderer.invoke("ai:read-pdf", { pages: input?.pages, model: input?.model }),
    cancel: (input) => ipcRenderer.invoke("ai:cancel", { kind: input?.kind }),
    openInstallGuide: (provider) => ipcRenderer.invoke("ai:install-guide", { provider }),
    // Opens the app's own key window; resolves to { saved } and never carries the key.
    promptGeminiKey: () => ipcRenderer.invoke("ai:gemini-key-prompt"),
    clearGeminiKey: () => ipcRenderer.invoke("ai:gemini-key-clear"),
    openStudyFolder: (input) =>
      ipcRenderer.invoke("ai:study-folder", {
        title: typeof input?.title === "string" ? input.title.slice(0, 120) : "",
        material: typeof input?.material === "string" ? input.material.slice(0, 200_000) : "",
      }),
  },
});
