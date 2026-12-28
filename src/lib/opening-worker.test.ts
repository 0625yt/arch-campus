import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

const files = { "/opening.html": "public/opening.html", "/offline.html": "public/offline.html" };
type Handler = (event: unknown) => void;

/** Runs public/sw.js as the browser would, with a server that numbers its answers. */
function worker({ flagged }: { flagged: boolean }) {
  const handlers: Record<string, Handler> = {};
  const asked: string[] = [];
  const match = async (key: string) =>
    key in files ? new Response(readFileSync(files[key as keyof typeof files], "utf8")) : undefined;
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (type: string, handler: Handler) => {
        handlers[type] = handler;
      },
      location: { origin: "https://arch.test" },
    },
    caches: { has: async () => flagged, open: async () => ({ match }) },
    fetch: async (request: { url: string }) => {
      asked.push(new URL(request.url).pathname + new URL(request.url).search);
      return new Response(`home ${asked.length}`);
    },
    crypto,
    Date,
    Response,
    URL,
  });
  const go = async (path: string, extra = {}) => {
    let answer: Promise<Response> | undefined;
    handlers.fetch({
      request: {
        url: `https://arch.test${path}`,
        method: "GET",
        mode: "navigate",
        referrer: "",
        isReloadNavigation: false,
        ...extra,
      },
      respondWith: (value: Promise<Response>) => {
        answer = value;
      },
      waitUntil: () => {},
    });
    return (await answer)?.text() ?? "";
  };
  return { go, asked };
}
const nextOf = (page: string) => page.match(/\/dashboard\?opened=[\w-]+/)?.[0] ?? "";

describe("opening the app through public/sw.js", () => {
  let app: ReturnType<typeof worker>;
  beforeEach(() => {
    app = worker({ flagged: true });
  });

  it("shows the opening screen, then the page it already asked for", async () => {
    const page = await app.go("/dashboard");
    expect(page).toContain("arch를 여는 중이에요.");
    expect(page).not.toContain("OPENING_KEY");
    expect(await app.go(nextOf(page))).toBe("home 1");
    expect(app.asked).toEqual(["/dashboard"]);
  });
  it("gives the held page to no other window", async () => {
    const page = await app.go("/dashboard");
    expect(await app.go("/dashboard", { referrer: "https://arch.test/login" })).toBe("home 2");
    expect(await app.go("/dashboard?opened=other")).toBe("home 3");
    expect(await app.go(nextOf(page))).toBe("home 1");
  });
  it("gives it once, and never the opening screen twice in a row", async () => {
    const next = nextOf(await app.go("/dashboard"));
    await app.go(next);
    expect(await app.go(next)).toBe("home 2");
  });
  it("leaves reloads and browser tabs alone", async () => {
    expect(await app.go("/dashboard", { isReloadNavigation: true })).toBe("home 1");
    expect(await worker({ flagged: false }).go("/dashboard")).toBe("home 1");
  });
});
