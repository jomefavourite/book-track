import { describe, it, expect } from "vitest";
import {
  MIN_SURFACE_CONTRAST,
  contrastRatio,
  getBrandCssVars,
  getBrandTheme,
} from "./brandColor";

const LIGHT_SURFACES = ["#ffffff"];
// --background and --card in dark mode
const DARK_SURFACES = ["#0a0a0a", "#171717"];

function minContrast(color: string, surfaces: string[]) {
  return Math.min(...surfaces.map((s) => contrastRatio(color, s) ?? 0));
}

describe("contrastRatio", () => {
  it("matches the WCAG extremes", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("rejects invalid colors", () => {
    expect(contrastRatio("red", "#ffffff")).toBeNull();
  });
});

describe("getBrandTheme", () => {
  it("returns null for missing or invalid colors", () => {
    expect(getBrandTheme(undefined)).toBeNull();
    expect(getBrandTheme("#abc")).toBeNull();
    expect(getBrandTheme("blue", "dark")).toBeNull();
  });

  it("keeps a mid brand color unchanged in both modes", () => {
    expect(getBrandTheme("#2563eb", "light")?.brand).toBe("#2563eb");
    expect(getBrandTheme("#2563eb", "dark")?.brand).toBe("#2563eb");
  });

  it("keeps a near-black brand in light mode but lightens it in dark mode", () => {
    expect(getBrandTheme("#111827", "light")?.brand).toBe("#111827");

    const dark = getBrandTheme("#111827", "dark")!;
    expect(dark.brand).not.toBe("#111827");
    expect(minContrast(dark.brand, DARK_SURFACES)).toBeGreaterThanOrEqual(
      MIN_SURFACE_CONTRAST
    );
  });

  it("keeps a near-white brand in dark mode but darkens it in light mode", () => {
    expect(getBrandTheme("#f5f5f5", "dark")?.brand).toBe("#f5f5f5");

    const light = getBrandTheme("#f5f5f5", "light")!;
    expect(light.brand).not.toBe("#f5f5f5");
    expect(minContrast(light.brand, LIGHT_SURFACES)).toBeGreaterThanOrEqual(
      MIN_SURFACE_CONTRAST
    );
  });

  it("adjusts only as far as needed", () => {
    // Just past the threshold, so it should land close to 3:1, not at white.
    const dark = getBrandTheme("#111827", "dark")!;
    expect(minContrast(dark.brand, DARK_SURFACES)).toBeLessThan(
      MIN_SURFACE_CONTRAST + 0.2
    );
  });

  it.each([
    ["#111827", "light"],
    ["#111827", "dark"],
    ["#f5f5f5", "light"],
    ["#f5f5f5", "dark"],
    ["#2563eb", "light"],
    ["#2563eb", "dark"],
    ["#000000", "dark"],
    ["#ffffff", "light"],
    ["#ffff00", "light"],
  ] as const)(
    "gives %s in %s mode a visible fill with readable text",
    (hex, mode) => {
      const theme = getBrandTheme(hex, mode)!;
      const surfaces = mode === "dark" ? DARK_SURFACES : LIGHT_SURFACES;
      expect(minContrast(theme.brand, surfaces)).toBeGreaterThanOrEqual(
        MIN_SURFACE_CONTRAST
      );
      expect(
        contrastRatio(theme.brandForeground, theme.brand)
      ).toBeGreaterThanOrEqual(4.5);
    }
  );

  it("tints soft and border colors from the adjusted brand", () => {
    const dark = getBrandTheme("#000000", "dark")!;
    expect(dark.brandSoft).not.toContain("rgba(0, 0, 0");
    expect(dark.brandBorder).not.toContain("rgba(0, 0, 0");
  });
});

describe("getBrandCssVars", () => {
  it("is empty without a valid brand color", () => {
    expect(getBrandCssVars(undefined)).toEqual({});
    expect(getBrandCssVars("nope")).toEqual({});
  });

  it("emits a light and a dark set", () => {
    const vars = getBrandCssVars("#111827");
    expect(vars["--brand-light"]).toBe("#111827");
    expect(vars["--brand-dark"]).toBe(getBrandTheme("#111827", "dark")!.brand);
    expect(Object.keys(vars).sort()).toEqual(
      [
        "--brand-dark",
        "--brand-dark-border",
        "--brand-dark-foreground",
        "--brand-dark-soft",
        "--brand-light",
        "--brand-light-border",
        "--brand-light-foreground",
        "--brand-light-soft",
      ].sort()
    );
  });
});
