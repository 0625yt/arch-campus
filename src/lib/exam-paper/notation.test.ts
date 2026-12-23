import { describe, expect, it } from "vitest";
import { wrapNotation } from "./notation";

describe("wrapNotation", () => {
  it("wraps plain chemical formulas", () => {
    expect(wrapNotation("2 H2 + O2 → 2 H2O")).toBe("2 \\ce{H2} + \\ce{O2} → 2 \\ce{H2O}");
    expect(wrapNotation("NH3를 만든다. (NH4)2SO4")).toBe("\\ce{NH3}를 만든다. \\ce{(NH4)2SO4}");
    expect(wrapNotation("Fe2O3")).toBe("\\ce{Fe2O3}");
  });

  it("wraps plain powers and subscripts", () => {
    expect(wrapNotation("n_i^2 = 10^20, T^2 ∝ a^3")).toBe(
      "\\(n_i^2 = 10^{20}\\), \\(T^2\\) ∝ \\(a^3\\)",
    );
    expect(wrapNotation("r^2 - 5r + 6 = 0")).toBe("\\(r^2 - 5r + 6 = 0\\)");
    expect(wrapNotation("농도 10^-7 cm^-3")).toBe("농도 \\(10^{-7}\\) \\(cm^{-3}\\)");
    expect(wrapNotation("I = I_S(e^{V/V_T}-1)")).toBe("\\(I = I_S\\)(\\(e^{V/V_T}-1\\))");
  });

  it("joins split equations and braces numeric scripts in written math", () => {
    expect(wrapNotation("\\(a_n\\) = \\(5a_{n-1}\\) - \\(6a_{n-2}\\)")).toBe(
      "\\(a_n = 5a_{n-1} - 6a_{n-2}\\)",
    );
    expect(wrapNotation("\\(10^-7\\)")).toBe("\\(10^{-7}\\)");
    expect(wrapNotation("\\(N_D = 2\\)×\\(10^{15}\\)")).toBe("\\(N_D = 2×10^{15}\\)");
    expect(wrapNotation("\\(N_D = 1e15\\)")).toBe("\\(N_D = 1 \\times 10^{15}\\)");
    expect(wrapNotation("μ_n = 1350")).toBe("\\(μ_n = 1350\\)");
    // A colour would spill over, and code is code.
    expect(wrapNotation("\\(\\color{red}x\\) + \\(y\\)")).toBe("\\(\\color{red}x\\) + \\(y\\)");
    expect(wrapNotation("`\\(x\\) + \\(y\\)`")).toBe("`\\(x\\) + \\(y\\)`");
  });

  it("leaves code names and variables alone", () => {
    expect(wrapNotation("print(append_item(2)), read_int('abc')")).toBe(
      "print(append_item(2)), read_int('abc')",
    );
    expect(wrapNotation("M1·V1 = M2·V2")).toBe("M1·V1 = M2·V2");
  });

  it("leaves rendered spans, plain words and node names alone", () => {
    const done = "\\(x^2\\) and \\ce{H2O} and `a[1]^2` and $y_1$";
    expect(wrapNotation(done)).toBe(done);
    expect(wrapNotation("NaCl, CO, A4 용지, IPv4, MP3, v1에서")).toBe(
      "NaCl, CO, A4 용지, IPv4, MP3, v1에서",
    );
    expect(wrapNotation("C1에서 C2까지", new Set(["C1", "C2"]))).toBe("C1에서 C2까지");
    expect(wrapNotation("Fe3+ 이온")).toBe("Fe3+ 이온");
  });
});
