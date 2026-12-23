import { afterEach, describe, expect, it, vi } from "vitest";
import { logServerError } from "./server-log";

describe("logServerError", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs a masked one-line summary instead of the raw object", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logServerError("[test]", {
      name: "PostgrestError",
      code: "23505",
      message: "Key (email)=(kim@example.com) already exists",
      details: "secret row",
    });
    expect(spy).toHaveBeenCalledWith(
      "[test]",
      "PostgrestError code=23505 Key (email)=([masked-email]) already exists",
    );
  });
});
