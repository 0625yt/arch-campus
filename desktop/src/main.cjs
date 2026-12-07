// arch-campus desktop shell: opens the arch-campus web app in its own window
// and lets it call the student's own Claude Code on this computer.
const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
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
  runStudyTask,
  RunnerError,
} = require("./claude-runner.cjs");

const DEFAULT_URL = "https://archcampus.kr/dashboard";
const INSTALL_GUIDE_URL = "https://code.claude.com/docs/en/setup";

// A different start URL is for development only; the packaged app always opens production.
const START_URL = (!app.isPackaged && process.env.ARCH_DESKTOP_URL) || DEFAULT_URL;

// Only development builds may point at a different claude binary.
if (app.isPackaged) delete process.env.ARCH_CLAUDE_PATH;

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

app.on("before-quit", () => {
  running?.abort();
  stopLogin();
});

app.whenReady().then(() => {
  // Camera, microphone, location and the like: no.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
