// Offline reader for what src/lib/offline/store.ts saved. Works without the server: the service
// worker keeps this page and this file. Every saved string is set with textContent, never HTML.
(() => {
  "use strict";
  const DB = "arch-offline";
  const STORE = "items";
  const OWNER_KEY = "arch.offline.owner";
  const SEEN_KEY = "arch.offline.seen";
  const MAX_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
  const app = document.getElementById("app");

  function el(tag, props, children) {
    // Tag names are literals in this file; text goes in through textContent only.
    // bearer:disable javascript_lang_dangerous_insert_html
    const node = document.createElement(tag);
    if (props) {
      for (const [name, value] of Object.entries(props)) {
        if (name === "text") node.textContent = value;
        else if (name === "on") node.addEventListener("click", value);
        else node.setAttribute(name, value);
      }
    }
    for (const child of children || []) if (child) node.append(child);
    return node;
  }

  function wipe() {
    return new Promise((resolve) => {
      const request = indexedDB.deleteDatabase(DB);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  }

  function readAll() {
    return new Promise((resolve) => {
      const request = indexedDB.open(DB);
      request.onupgradeneeded = () => {
        // Nothing was ever saved here: leave no empty database behind.
        request.transaction.abort();
      };
      request.onerror = () => resolve([]);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.close();
          resolve([]);
          return;
        }
        const all = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
        all.onsuccess = () => {
          db.close();
          resolve(all.result || []);
        };
        all.onerror = () => {
          db.close();
          resolve([]);
        };
      };
    });
  }

  function page(title, lead, children, back) {
    // Only elements built by el() above, never parsed markup.
    // bearer:disable javascript_lang_dangerous_insert_html
    app.replaceChildren(
      back ? el("button", { class: "back", type: "button", text: "‹ 목록", on: back }) : el("a", { class: "back", href: "/dashboard", text: "‹ arch 열기" }),
      el("h1", { text: title }),
      lead ? el("p", { text: lead }) : null,
      ...children,
    );
    window.scrollTo(0, 0);
  }

  function showList(items) {
    const summaries = items.filter((item) => item.kind === "summary");
    const quizzes = items.filter((item) => item.kind === "quiz");
    if (items.length === 0) {
      page("저장한 요약과 문제가 없어요", "설정의 \"인터넷 없이 공부하기\"를 켠 뒤 요약이나 문제를 한 번 열면 이 기기에 저장돼요.", []);
      return;
    }
    const group = (label, list) =>
      list.length === 0
        ? null
        : el("section", null, [
            el("h2", { text: label }),
            el(
              "ul",
              { class: "list" },
              list
                .sort((a, b) => b.openedAt - a.openedAt)
                .map((item) =>
                  el("li", null, [
                    el("button", { class: "item", type: "button", on: () => open(item) }, [
                      el("b", { text: item.title }),
                      el("span", {
                        text: [item.course, item.kind === "quiz" ? `${item.questions.length}문제` : null].filter(Boolean).join(" · "),
                      }),
                    ]),
                  ]),
                ),
            ),
          ]);
    page("저장한 요약과 문제", "인터넷이 없어도 이 기기에 저장한 것은 볼 수 있어요.", [group("요약", summaries), group("문제", quizzes)]);
  }

  function currentOwner() {
    try {
      return localStorage.getItem(OWNER_KEY);
    } catch (_) {
      return null;
    }
  }

  // The account this screen was drawn for. Sign-out or another account in any tab changes the
  // key, and then nothing read earlier may be shown again.
  let shownFor = null;

  // Bumped by every start(): a read begun for an older screen must not draw anything.
  let generation = 0;

  async function open(item) {
    const owner = currentOwner();
    const mine = generation;
    if (!owner || owner !== shownFor || item.ownerId !== owner) {
      start();
      return;
    }
    // Read it again: it may have been deleted (switched off, signed out) since the list was drawn.
    const items = (await readAll()).filter((other) => other.ownerId === owner);
    // Signed out, switched account or redrawn while reading: drop this result.
    if (mine !== generation || currentOwner() !== owner || shownFor !== owner) return;
    const fresh = items.find((other) => other.key === item.key);
    if (!fresh) {
      start();
      return;
    }
    if (fresh.kind === "summary") showSummary(fresh, items);
    else showQuiz(fresh, items, 0);
  }

  function showSummary(item, items) {
    const doc = el("article", { class: "doc" });
    let list = null;
    for (const block of item.blocks) {
      if (block.t !== "li") list = null;
      if (block.t === "h") doc.append(el("h3", { text: block.x }));
      else if (block.t === "p") doc.append(el("p", { text: block.x }));
      else if (block.t === "quote") doc.append(el("blockquote", { text: block.x }));
      else if (block.t === "code") doc.append(el("pre", { text: block.x }));
      else if (block.t === "li") {
        if (!list) {
          list = el("ul");
          doc.append(list);
        }
        list.append(el("li", { text: block.x }));
      } else if (block.t === "table") {
        doc.append(el("table", null, block.rows.map((row) => el("tr", null, row.map((cell) => el("td", { text: cell }))))));
      }
    }
    page(item.title, item.course || null, [doc], () => start());
  }

  function showQuiz(item, items, index) {
    const q = item.questions[index];
    const total = item.questions.length;
    const answer = el("div", { class: "answer", hidden: "" }, [
      el("b", { text: `정답: ${q.choices ? q.answer : ""}` }),
      q.choices ? null : el("div", { text: q.answer }),
      el("div", { text: q.explanation }),
    ]);
    const reveal = () => answer.removeAttribute("hidden");
    const body = [el("div", { class: "count", text: `${index + 1} / ${total}` }), el("div", { class: "stem", text: q.stem })];
    if (q.passage) body.push(el("div", { class: "passage", text: q.passage }));
    if (q.choices) {
      const buttons = q.choices.map((choice) =>
        el("button", { class: "choice", type: "button" }, [el("b", { text: choice.key }), el("span", { text: choice.text })]),
      );
      buttons.forEach((button, i) =>
        button.addEventListener("click", () => {
          for (const [j, other] of buttons.entries()) {
            other.disabled = true;
            if (q.choices[j].key === q.answer) other.dataset.state = "right";
          }
          if (q.choices[i].key !== q.answer) button.dataset.state = "wrong";
          reveal();
        }),
      );
      body.push(el("div", { class: "choices" }, buttons));
    } else {
      body.push(el("button", { class: "soft", type: "button", text: "직접 떠올려 본 뒤 답 보기", on: reveal }));
    }
    body.push(answer);
    const nav = el("div", { class: "nav" }, [
      index > 0 ? el("button", { class: "soft", type: "button", text: "이전", on: () => showQuiz(item, items, index - 1) }) : el("span"),
      index < total - 1 ? el("button", { class: "soft", type: "button", text: "다음", on: () => showQuiz(item, items, index + 1) }) : el("span"),
    ]);
    page(item.title, item.course || null, [el("section", { class: "question" }, body), nav, el("p", { class: "note", text: "여기서 푼 결과는 기록되지 않아요. 인터넷에 연결되면 arch에서 다시 풀어 기록을 남겨 보세요." })], () => start());
  }

  async function start() {
    const mine = ++generation;
    shownFor = null;
    app.replaceChildren(el("p", { text: "불러오는 중…" }));
    let owner = null;
    let seen = NaN;
    try {
      owner = localStorage.getItem(OWNER_KEY);
      seen = Number(localStorage.getItem(SEEN_KEY));
    } catch (_) {
      // Blocked storage: nothing can be saved or read.
    }
    if (!owner || !("indexedDB" in window)) {
      showList([]);
      return;
    }
    // Same rule as the app: 30 days without opening arch here and the copies are gone.
    if (Number.isFinite(seen) && seen > 0 && Date.now() - seen > MAX_IDLE_MS) {
      await wipe();
      showList([]);
      return;
    }
    try {
      localStorage.setItem(SEEN_KEY, String(Date.now()));
    } catch (_) {}
    const items = (await readAll()).filter((item) => item.ownerId === owner);
    // A newer start() took over, or signed out while reading.
    if (mine !== generation) return;
    if (currentOwner() !== owner) {
      showList([]);
      return;
    }
    shownFor = owner;
    showList(items);
  }

  // Another tab signed out, switched account or turned saving off: drop what is on screen.
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === OWNER_KEY) start();
  });
  const recheck = () => {
    if (document.visibilityState === "visible" && currentOwner() !== shownFor) start();
  };
  document.addEventListener("visibilitychange", recheck);
  window.addEventListener("pageshow", recheck);

  start();
})();
