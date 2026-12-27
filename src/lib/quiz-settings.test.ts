import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type QuizSettings, readQuizSettings, saveQuizSettings } from "./quiz-settings";

const store = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
  });
});
afterEach(() => {
  store.clear();
  vi.unstubAllGlobals();
});

const settings: QuizSettings = {
  difficulty: "어려움",
  count: 20,
  kinds: ["multiple-choice", "essay"],
  style: "classic",
  paperMode: "weak",
};

it("gives back the last choices", () => {
  expect(readQuizSettings()).toBeNull();
  saveQuizSettings(settings);
  expect(readQuizSettings()).toEqual(settings);
});

it.each([
  { difficulty: "최상" },
  { count: 0 },
  { count: 51 },
  { count: 2.5 },
  { kinds: [] },
  { kinds: "essay" },
  { style: "old" },
])("ignores stored choices the form no longer offers: %o", (bad) => {
  saveQuizSettings({ ...settings, ...bad } as QuizSettings);
  expect(readQuizSettings()).toBeNull();
});

it("ignores broken or blocked storage", () => {
  store.set("arch.quiz-settings", "{");
  expect(readQuizSettings()).toBeNull();
  vi.stubGlobal("window", {});
  expect(readQuizSettings()).toBeNull();
  expect(() => saveQuizSettings(settings)).not.toThrow();
});
