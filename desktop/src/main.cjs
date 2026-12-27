// arch-campus desktop shell: opens the arch-campus web app in its own window
// and lets it call the student's own Claude Code on this computer.
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
  systemPreferences,
} = require("electron");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { isAllowedUrl, originOf } = require("./origins.cjs");
const {
  PROTOCOL,
  isOAuthStart,
  parseAuthLink,
  callbackUrl,
  findAuthLink,
} = require("./deep-link.cjs");
const {
  getStatus,
  startLogin,
  stopLogin,
  runPdfRead,
  runStudyTask,
  runPrompt,
  RunnerError,
} = require("./claude-runner.cjs");
const codex = require("./codex-runner.cjs");
const gemini = require("./gemini-runner.cjs");
const { prepareStudyWorkspace } = require("./study-workspace.cjs");
const { prepareUpdate } = require("./updater.cjs");
const { settingsUrl, allowPermission, isSetupDone, markSetupDone } = require("./setup.cjs");

const DEFAULT_URL = "https://archcampus.kr/dashboard";
const AI_SETTINGS_PATH = "/dashboard/settings";
const INSTALL_GUIDE_URL = "https://code.claude.com/docs/en/setup";
/** Where each provider's setup lives. Gemini needs no install, only a key from AI Studio. */
const GUIDE_URLS = Object.freeze({
  claude: INSTALL_GUIDE_URL,
  codex: "https://developers.openai.com/codex/cli",
  gemini: "https://aistudio.google.com/apikey",
});
const RELEASES_URL = "https://github.com/0625yt/arch-campus/releases/latest";
const UPDATE_FIRST_CHECK_MS = 10_000;
const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

// A different start URL is for development only; the packaged app always opens production.
const START_URL = (!app.isPackaged && process.env.ARCH_DESKTOP_URL) || DEFAULT_URL;

// Only development builds may point at a different claude binary.
if (app.isPackaged) {
  delete process.env.ARCH_CLAUDE_PATH;
  delete process.env.ARCH_CODEX_PATH;
}

/** Created on first use: app.getPath("userData") is ready by the time a page calls us. */
let geminiStore = null;
function geminiKeys() {
  geminiStore ??= gemini.createKeyStore({ dir: app.getPath("userData"), crypto: safeStorage });
  return geminiStore;
}

/** "claude" when the page sends nothing (pages written before GPT and Gemini). */
function providerOf(input) {
  const name = input?.provider ?? "claude";
  if (name === "claude" || name === "codex" || name === "gemini") return name;
  throw new RunnerError("bad_provider", "지원하지 않는 AI예요.");
}

const APP_ORIGIN = originOf(START_URL);

/** Supabase pages other than the OAuth start (email links, verify) stay in the window. */
function isSignInUrl(url) {
  const origin = originOf(url);
  if (!origin) return false;
  const { hostname, protocol } = new URL(origin);
  return protocol === "https:" && hostname.endsWith(".supabase.co");
}

function staysInWindow(url) {
  return isAllowedUrl(url, { packaged: app.isPackaged }) || isSignInUrl(url);
}

function openOutside(url) {
  if (/^https?:/i.test(url)) void shell.openExternal(url);
}

let mainWindow = null;
let running = null;
let runningKind = null;
let pendingAuthLink = null;

/** Finish a sign-in the system browser handed back through archcampus://. */
function openAuthLink(url) {
  const link = parseAuthLink(url);
  if (!link) return;
  if (!mainWindow) {
    pendingAuthLink = url;
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  void mainWindow.loadURL(callbackUrl(APP_ORIGIN, link));
}

function fromOurPage(event) {
  const frame = event.senderFrame;
  return (
    mainWindow !== null &&
    frame !== null &&
    frame === mainWindow.webContents.mainFrame &&
    // origin is "null" for sandboxed or opaque frames, which never match.
    isAllowedUrl(frame.origin || frame.url, { packaged: app.isPackaged })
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

/** One status check per provider at a time; repeated calls share it. */
const statusChecks = new Map();
handle("ai:status", (input) => {
  const provider = providerOf(input);
  if (!statusChecks.has(provider)) {
    const check =
      provider === "codex"
        ? codex.getStatus()
        : provider === "gemini"
          ? gemini.getStatus({ store: geminiKeys() })
          : getStatus();
    statusChecks.set(provider, check);
    check.finally(() => statusChecks.delete(provider)).catch(() => {});
  }
  return statusChecks.get(provider);
});
handle("ai:login", (input) => {
  const provider = providerOf(input);
  if (provider === "codex") return codex.startLogin();
  if (provider === "gemini")
    throw new RunnerError("bad_provider", "Gemini는 API 키를 넣어 연결해요.");
  return startLogin();
});
handle("ai:install-guide", (input) => shell.openExternal(GUIDE_URLS[providerOf(input)]));
// The key is typed into our own local window, not the web page, and goes from
// there to the encrypted file. The page only learns whether it was saved.
handle("ai:gemini-key-prompt", () => openKeyEntry());
// Experimental: a study folder for the student's own Antigravity, with our tools as
// a workspace MCP server. We only write files and open the folder; the student
// starts Antigravity and talks to it themselves.
let preparingFolder = false;
handle("ai:study-folder", async (input) => {
  if (preparingFolder) throw new RunnerError("busy", "공부 폴더를 준비하는 중이에요.");
  preparingFolder = true;
  try {
    return await openStudyFolder(input);
  } finally {
    preparingFolder = false;
  }
});

async function openStudyFolder(input) {
  const { dir, materialFile } = await prepareStudyWorkspace({
    root: join(app.getPath("documents"), "arch-campus 공부"),
    title: typeof input?.title === "string" ? input.title : "",
    material: typeof input?.material === "string" ? input.material : "",
    execPath: process.execPath,
    serverPath: join(__dirname, "study-mcp-server.cjs"),
  });
  await shell.openPath(dir);
  return { materialFile };
}
handle("ai:gemini-key-clear", async () => {
  await geminiKeys().remove();
  return null;
});
handle("ai:cancel", (input) => {
  // A page may cancel only its own kind of work ("read-pdf"), so leaving the upload
  // page never stops a summary another page started. No kind cancels anything.
  const kind = typeof input?.kind === "string" ? input.kind : null;
  if (!kind || runningKind === kind) running?.abort();
  return null;
});
/** AI work runs one at a time, and ai:cancel stops whichever it is. */
async function runExclusive(input, work, kind = "study") {
  if (running) throw new RunnerError("busy", "이전 작업이 끝난 뒤에 다시 시도해 주세요.");
  running = new AbortController();
  runningKind = kind;
  try {
    return await work(providerOf(input), running.signal);
  } finally {
    running = null;
    runningKind = null;
  }
}
// Page images go only to the student's Claude Code; the page checks that it is the chosen AI.
handle("ai:read-pdf", (input) =>
  runExclusive(
    input,
    (_provider, signal) => runPdfRead({ pages: input?.pages, model: input?.model }, { signal }),
    "read-pdf",
  ),
);
handle("ai:run", (input) =>
  runExclusive(input, (provider, signal) => {
    const task = { task: input?.task, material: input?.material, question: input?.question };
    // The page is ours, but check sizes here too before anything is spawned or sent.
    if (typeof task.material === "string" && task.material.length > 200_000) {
      throw new RunnerError("material_too_long", "자료가 너무 길어요. 나눠서 넣어 주세요.");
    }
    if (provider === "codex") return codex.runStudyTask(task, { signal });
    if (provider === "gemini") {
      return gemini.runStudyTask(task, { store: geminiKeys(), signal });
    }
    return runStudyTask(task, { signal });
  }),
);
// A complete prompt built by our web app; the runners check its size.
handle("ai:generate", (input) =>
  runExclusive(input, (provider, signal) => {
    const request = { prompt: input?.prompt, tier: input?.tier, json: input?.json };
    if (provider === "codex") return codex.runPrompt(request, { signal });
    if (provider === "gemini") {
      return gemini.runPrompt(request, { store: geminiKeys(), signal });
    }
    return runPrompt(request, { signal });
  }),
);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 390,
    minHeight: 600,
    title: "arch-campus",
    backgroundColor: "#f5f5f7",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
    },
  });

  // Links to other sites open in the student's browser, not in this window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  // arch-campus and its sign-in pages stay in the window; every other site
  // opens in the student's browser, so this window only ever shows arch-campus.
  const guard = (event, url) => {
    // Google sign-in goes to the system browser and comes back via archcampus://.
    if (isOAuthStart(url)) {
      event.preventDefault();
      openOutside(url);
      return;
    }
    if (staysInWindow(url)) return;
    event.preventDefault();
    openOutside(url);
  };
  mainWindow.webContents.on("will-navigate", guard);
  mainWindow.webContents.on("will-redirect", guard);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(START_URL);
  if (pendingAuthLink) {
    const link = pendingAuthLink;
    pendingAuthLink = null;
    openAuthLink(link);
  }
}

if (!app.requestSingleInstanceLock()) app.quit();

// Windows and Linux pass archcampus:// links as arguments; macOS uses open-url.
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [
    require("node:path").resolve(process.argv[1]),
  ]);
} else {
  app.setAsDefaultProtocolClient(PROTOCOL);
}
pendingAuthLink = findAuthLink(process.argv);

app.on("open-url", (event, url) => {
  event.preventDefault();
  openAuthLink(url);
});

app.on("second-instance", (_event, argv) => {
  const link = findAuthLink(argv);
  if (link) {
    openAuthLink(link);
    return;
  }
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

// --- Updates -------------------------------------------------------------
// Web changes reach the app as soon as they are deployed, because the window
// loads archcampus.kr. Only changes to this shell need a new app version.
let updateState = "idle"; // idle | checking | asked | ready-on-quit | installing
let pendingInstall = null;
let manualNoticeShown = false;

/** Shows a dialog over the window when there is one; macOS may have none open. */
function ask(options) {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
}

async function checkForUpdate() {
  if (!app.isPackaged || updateState !== "idle") return;
  updateState = "checking";
  try {
    let update = null;
    try {
      update = await prepareUpdate({
        currentVersion: app.getVersion(),
        exePath: app.getPath("exe"),
      });
    } catch {
      return; // Offline or a bad download: try again at the next check.
    }
    if (!update) return;
    if (update.manual) {
      if (manualNoticeShown) return;
      manualNoticeShown = true;
      const { response } = await ask({
        type: "info",
        buttons: ["새 버전 받기", "닫기"],
        defaultId: 0,
        cancelId: 1,
        message: `새 버전 ${update.version}이 나왔어요`,
        detail:
          "앱을 '응용 프로그램' 폴더로 옮겨 두면 다음부터는 자동으로 업데이트돼요. 지금은 새 설치 파일을 받아 주세요.",
      });
      if (response === 0) openOutside(RELEASES_URL);
      return;
    }
    updateState = "asked";
    const { response } = await ask({
      type: "info",
      buttons: ["지금 업데이트", "나중에"],
      defaultId: 0,
      cancelId: 1,
      message: `새 버전 ${update.version}이 준비됐어요`,
      detail:
        "지금 업데이트하면 앱이 잠깐 닫혔다가 새 버전으로 다시 열려요. 나중에를 고르면 앱을 끌 때 설치돼요.",
    });
    pendingInstall = { update, relaunch: response === 0 };
    updateState = "ready-on-quit";
    if (response === 0) app.quit();
  } catch {
    // A dialog that failed to open: ask again at the next check.
  } finally {
    if (updateState === "checking" || updateState === "asked") updateState = "idle";
  }
}

app.on("before-quit", () => {
  quitting = true;
  running?.abort();
  stopLogin();
  codex.stopLogin();
});

// will-quit comes only once quitting is certain, after every window has closed.
app.on("will-quit", () => {
  if (updateState === "ready-on-quit" && pendingInstall) {
    updateState = "installing";
    pendingInstall.update.install(pendingInstall.relaunch);
    pendingInstall = null;
  }
});

// --- Gemini key entry --------------------------------------------------------
const KEY_ENTRY_PAGE = join(__dirname, "key-entry", "index.html");
let keyEntry = null; // { window, done }

function openKeyEntry() {
  if (keyEntry) {
    keyEntry.window.focus();
    return keyEntry.done;
  }
  const window = new BrowserWindow({
    width: 460,
    height: 330,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    modal: Boolean(mainWindow),
    parent: mainWindow ?? undefined,
    title: "Gemini API 키 넣기",
    webPreferences: {
      preload: join(__dirname, "key-entry-preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  let finish;
  const done = new Promise((resolve) => {
    finish = resolve;
  });
  keyEntry = { window, done, finish };
  window.on("closed", () => {
    finish({ saved: false });
    keyEntry = null;
  });
  void window.loadFile(KEY_ENTRY_PAGE);
  return done;
}

function keyEntryHandle(channel, fn) {
  ipcMain.handle(channel, async (event, input) => {
    if (!keyEntry || event.sender !== keyEntry.window.webContents) return null;
    if (event.senderFrame?.url !== pathToFileURL(KEY_ENTRY_PAGE).href) return null;
    return fn(input);
  });
}

keyEntryHandle("key-entry:save", async (key) => {
  const entry = keyEntry; // the window this answer belongs to, even if a newer one opens
  let result;
  try {
    result = await gemini.saveKey(key, {
      store: geminiKeys(),
      stillWanted: () => keyEntry === entry && !entry.window.isDestroyed(),
    });
  } catch (error) {
    return failure(error);
  }
  if (!result.saved) return { ok: false, code: "cancelled", message: "저장하지 않았어요." };
  entry?.finish({ saved: true });
  if (entry && !entry.window.isDestroyed()) entry.window.close();
  return { ok: true };
});
keyEntryHandle("key-entry:cancel", () => {
  keyEntry?.window.close();
  return null;
});

// --- First-run setup -------------------------------------------------------
let setupWindow = null;
let quitting = false;
const SETUP_PAGE = join(__dirname, "onboarding", "index.html");

function finishSetup() {
  try {
    markSetupDone(app.getPath("userData"));
  } catch {
    // Not fatal: the assistant simply shows again next time.
  }
}

function openSetup() {
  if (setupWindow) {
    setupWindow.focus();
    return;
  }
  setupWindow = new BrowserWindow({
    width: 720,
    height: 520,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: "arch-campus 설정 도우미",
    backgroundColor: "#f5f5f7",
    parent: mainWindow ?? undefined,
    webPreferences: {
      preload: join(__dirname, "onboarding-preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  setupWindow.setMenuBarVisibility(false);
  setupWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  setupWindow.webContents.on("will-navigate", (event) => event.preventDefault());
  setupWindow.webContents.on("will-redirect", (event) => event.preventDefault());
  // Closing the window by hand counts as done too; quitting midway does not.
  setupWindow.on("close", () => {
    if (!quitting) finishSetup();
  });
  setupWindow.on("closed", () => {
    setupWindow = null;
  });
  void setupWindow.loadFile(SETUP_PAGE);
}

function micStatus() {
  if (process.platform !== "darwin" && process.platform !== "win32") return "unknown";
  try {
    return systemPreferences.getMediaAccessStatus("microphone");
  } catch {
    return "unknown";
  }
}

function setupHandle(channel, fn) {
  ipcMain.handle(channel, async (event, input) => {
    if (!setupWindow || event.sender !== setupWindow.webContents) return null;
    if (event.senderFrame?.url !== pathToFileURL(SETUP_PAGE).href) return null;
    return fn(input);
  });
}

setupHandle("setup:state", async () => ({
  mic: micStatus(),
  loginItem: app.getLoginItemSettings().openAtLogin,
  ai: await getStatus().catch(() => null),
}));
setupHandle("setup:ask-mic", async () => {
  if (process.platform === "darwin" && micStatus() === "not-determined") {
    await systemPreferences.askForMediaAccess("microphone");
  }
  return micStatus();
});
setupHandle("setup:open-settings", async (pane) => {
  const url = settingsUrl(process.platform, pane);
  if (url) await shell.openExternal(url);
});
setupHandle("setup:test-notification", () => {
  if (!Notification.isSupported()) return false;
  new Notification({ title: "arch-campus", body: "알림이 이렇게 보여요." }).show();
  return true;
});
setupHandle("setup:login-item", (on) => {
  if (process.platform === "darwin" || process.platform === "win32") {
    app.setLoginItemSettings({ openAtLogin: on === true });
  }
  return app.getLoginItemSettings().openAtLogin;
});
setupHandle("setup:finish", (next) => {
  finishSetup();
  setupWindow?.close();
  if (next === "ai-settings" && mainWindow) {
    void mainWindow.loadURL(new URL(AI_SETTINGS_PATH, APP_ORIGIN).toString());
  }
  mainWindow?.focus();
});

function buildMenu() {
  const setupItem = { label: "설정 도우미…", click: () => openSetup() };
  const template = [
    ...(process.platform === "darwin"
      ? [
          {
            role: "appMenu",
            submenu: [
              { role: "about" },
              setupItem,
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : [{ label: "파일", submenu: [setupItem, { type: "separator" }, { role: "quit" }] }]),
    { role: "editMenu" },
    app.isPackaged
      ? {
          label: "보기",
          submenu: [
            { role: "reload" },
            { type: "separator" },
            { role: "resetZoom" },
            { role: "zoomIn" },
            { role: "zoomOut" },
            { type: "separator" },
            { role: "togglefullscreen" },
          ],
        }
      : { role: "viewMenu" },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function isOurPage(url) {
  return isAllowedUrl(url, { packaged: app.isPackaged });
}

app.whenReady().then(() => {
  // Windows shows notifications only for apps with an id.
  if (process.platform === "win32") app.setAppUserModelId("kr.archcampus.desktop");
  // Only the microphone (lecture recording) and notifications, only for arch-campus pages.
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) =>
    callback(
      allowPermission(permission, details, isOurPage(details?.requestingUrl || contents.getURL())),
    ),
  );
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin, details) => {
    const mediaTypes = details?.mediaType ? [details.mediaType] : [];
    return allowPermission(permission, { mediaTypes }, isOurPage(origin));
  });
  buildMenu();
  createWindow();
  if (!isSetupDone(app.getPath("userData"))) openSetup();
  setTimeout(() => void checkForUpdate(), UPDATE_FIRST_CHECK_MS);
  setInterval(() => void checkForUpdate(), UPDATE_INTERVAL_MS);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
