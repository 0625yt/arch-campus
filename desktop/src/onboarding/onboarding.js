(() => {
  var LABELS = ["환영", "마이크", "알림", "내 PC의 AI", "완료"];
  var mock = {
    platform: "darwin",
    getState: () =>
      Promise.resolve({
        mic: "not-determined",
        loginItem: false,
        ai: { installed: true, loggedIn: false },
      }),
    askMic: () => Promise.resolve("granted"),
    openSettings: () => Promise.resolve(),
    testNotification: () => Promise.resolve(),
    setLoginItem: (on) => Promise.resolve(!!on),
    finish: () => Promise.resolve(),
  };
  var api = window.archSetup || mock;
  var $ = (id) => document.getElementById(id);
  var cur = 0,
    state = { mic: "unknown", loginItem: false, ai: null };
  var isMac = api.platform === "darwin";

  function setError(msg) {
    $("error").textContent = msg || "";
  }
  async function call(fn) {
    try {
      setError("");
      return await fn();
    } catch (_e) {
      setError("문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
      return undefined;
    }
  }
  function btn(text, cls, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = `btn ${cls}`;
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
  }
  function setStatus(el, text, kind) {
    el.textContent = text;
    el.className = `status${kind ? ` ${kind}` : ""}`;
  }

  function renderSteps() {
    var ol = $("stepList");
    ol.textContent = "";
    LABELS.forEach((label, i) => {
      var li = document.createElement("li"),
        dot = document.createElement("span");
      dot.className = "dot";
      dot.setAttribute("aria-hidden", "true");
      if (i < cur) {
        li.className = "done";
        dot.textContent = "✓";
      }
      if (i === cur) li.setAttribute("aria-current", "step");
      li.appendChild(dot);
      li.appendChild(document.createTextNode(label));
      ol.appendChild(li);
    });
  }

  function renderMic() {
    var s = $("micStatus"),
      box = $("micActions"),
      hint = $("micHint");
    box.textContent = "";
    hint.hidden = true;
    if (state.mic === "granted") {
      setStatus(s, "✓ 허용됨", "ok");
      return;
    }
    if (state.mic === "denied" || state.mic === "restricted") {
      setStatus(s, "마이크 접근이 꺼져 있어요", "warn");
      box.appendChild(
        btn("시스템 설정 열기", "secondary", () => {
          call(() => api.openSettings("microphone"));
        }),
      );
      hint.textContent = isMac
        ? "개인정보 보호 및 보안 → 마이크에서 arch-campus를 켜 주세요"
        : "개인 정보 → 마이크에서 데스크톱 앱 접근을 켜 주세요";
      hint.hidden = false;
    } else {
      setStatus(s, "아직 허용하지 않았어요", "warn");
      box.appendChild(
        btn("마이크 허용하기", "secondary", async () => {
          var r = await call(() => api.askMic());
          if (r) state.mic = r;
          renderMic();
        }),
      );
    }
    box.appendChild(
      btn("나중에 할게요", "link", () => {
        go(cur + 1);
      }),
    );
  }

  function renderAi() {
    var ai = state.ai,
      s = $("aiStatus"),
      open = $("aiOpen");
    open.hidden = false;
    if (!ai) {
      setStatus(s, "확인하지 못했어요", "warn");
    } else if (!ai.installed) {
      setStatus(s, "Claude Code가 아직 없어요", "warn");
    } else if (!ai.loggedIn) {
      setStatus(s, "로그인이 필요해요", "warn");
    } else {
      setStatus(s, "✓ 연결됨", "ok");
      open.hidden = true;
    }
    $("loginItem").checked = !!state.loginItem;
  }

  async function refresh() {
    var st = await call(() => api.getState());
    if (st) state = st;
    renderMic();
    renderAi();
  }

  function go(i) {
    cur = Math.max(0, Math.min(LABELS.length - 1, i));
    document.querySelectorAll(".step").forEach((el) => {
      el.hidden = Number(el.dataset.step) !== cur;
    });
    $("back").hidden = cur === 0;
    $("next").textContent =
      cur === 0 ? "시작하기" : cur === LABELS.length - 1 ? "arch-campus 열기" : "다음";
    setError("");
    renderSteps();
    var h = document.querySelector(".step:not([hidden]) h1");
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
    if (cur === 1 || cur === 3) refresh();
  }

  $("back").addEventListener("click", () => {
    go(cur - 1);
  });
  $("next").addEventListener("click", () => {
    if (cur === LABELS.length - 1) call(() => api.finish("home"));
    else go(cur + 1);
  });
  $("notifTest").addEventListener("click", async () => {
    await call(() => api.testNotification());
    setStatus(
      $("notifStatus"),
      "알림이 보이지 않았다면 시스템 설정에서 arch-campus 알림을 켜 주세요",
      "warn",
    );
    $("notifOpen").hidden = false;
  });
  $("notifOpen").addEventListener("click", () => {
    call(() => api.openSettings("notifications"));
  });
  $("aiOpen").addEventListener("click", () => {
    call(() => api.finish("ai-settings"));
  });
  $("loginItem").addEventListener("change", async (e) => {
    var r = await call(() => api.setLoginItem(e.target.checked));
    state.loginItem = typeof r === "boolean" ? r : state.loginItem;
    e.target.checked = !!state.loginItem;
  });
  window.addEventListener("focus", () => {
    if (cur === 1 || cur === 3) refresh();
  });

  go(0);
  refresh();
})();
