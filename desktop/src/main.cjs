// arch-campus desktop shell: opens the arch-campus web app in its own window
// and lets it call the student's own Claude Code on this computer.
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { isAllowedUrl } = require("./origins.cjs");
const { getStatus, startLogin, runStudyTask, RunnerError } = require("./claude-runner.cjs");

const DEFAULT_URL = "https://arch-campus.vercel.app/dashboard";
const INSTALL_GUIDE_URL = "https://code.claude.com/docs/en/setup";

// A different start URL is for development only; the packaged app always opens production.
const START_URL = (!app.isPackaged && process.env.ARCH_DESKTOP_URL) || DEFAULT_URL;

let mainWindow = null;
let running = null;

function fromOurPage(event) {
  const frame = event.senderFrame;
  return (
    mainWindow !== null &&
    frame !== null &&
    frame === mainWindow.webContents.mainFrame &&
    isAllowedUrl(frame.url, { packaged: app.isPackaged })
  );
}

function failure(error) {
  if (error instanceof RunnerError) return { ok: false, code: error.code, message: error.message };
  return { ok: false, code: "unknown", message: "알 수 없는 문제가 생겼어요." };
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, input) => {
    if (!fromOurPage(event))
      return { ok: false, code: "forbidden", message: "허용되지 않은 페이지예요." };
    try {
      return { ok: true, data: await fn(input) };
    } catch (error) {
      return failure(error);
    }
  });
}

handle("ai:status", () => getStatus());
handle("ai:login", () => startLogin());
handle("ai:install-guide", () => shell.openExternal(INSTALL_GUIDE_URL));
handle("ai:cancel", () => {
  running?.abort();
  return null;
});
handle("ai:run", async (input) => {
  if (running) throw new RunnerError("busy", "이전 작업이 끝난 뒤에 다시 시도해 주세요.");
  running = new AbortController();
  try {
    return await runStudyTask(
      { task: input?.task, material: input?.material, question: input?.question },
      { signal: running.signal },
    );
  } finally {
    running = null;
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 390,
    minHeight: 600,
    title: "arch-campus",
    backgroundColor: "#f5f5f7",
    webPreferences: {
      preload: require("node:path").join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  // Links to other sites open in the student's browser, not in this window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  // Allow sign-in redirects (Supabase, Google) inside the window, but nothing
  // that is not http(s).
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!/^https?:/i.test(url)) event.preventDefault();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(START_URL);
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
