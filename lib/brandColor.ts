/**
 * Turns a community's brand color (#RRGGBB) into theme values that stay
 * visible in both light and dark mode.
 *
 * A brand color is used as a solid fill (buttons, badges, strips) on the page
 * and card surfaces. If it is too close to those surfaces (a near-black brand
 * in dark mode, a near-white one in light mode) it is mixed toward white or
 * black until it reaches a 3:1 contrast ratio, the WCAG minimum for UI
 * components. The text color on top is then picked for that adjusted color.
 */

export type ColorMode = "light" | "dark";

export type BrandTheme = {
  /** Solid brand color, e.g. buttons and progress fills */
  brand: string;
  /** Text color that passes contrast on top of `brand` */
  brandForeground: string;
  /** Low-alpha tint for banners and badge backgrounds */
  brandSoft: string;
  /** Mid-alpha tint for borders and rings */
  brandBorder: string;
};

type Rgb = { r: number; g: number; b: number };

/** WCAG 1.4.11 minimum contrast for UI components against their surroundings. */
export const MIN_SURFACE_CONTRAST = 3;

/**
 * Surfaces a brand fill sits on in each mode, matching `--background` and
 * `--card` in app/globals.css (oklch(1 0 0) / oklch(0.145 0 0) /
 * oklch(0.205 0 0)). A brand color must contrast with all of them.
 */
const SURFACES: Record<ColorMode, Rgb[]> = {
  light: [{ r: 255, g: 255, b: 255 }],
  dark: [
    { r: 10, g: 10, b: 10 },
    { r: 23, g: 23, b: 23 },
  ],
};

function hexToRgb(hex: string): Rgb | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

function contrast(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Contrast ratio between two #RRGGBB colors, or null if either is invalid. */
export function contrastRatio(hexA: string, hexB: string): number | null {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  return contrast(a, b);
}

function surfaceContrast(rgb: Rgb, mode: ColorMode): number {
  return Math.min(...SURFACES[mode].map((surface) => contrast(rgb, surface)));
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return {
    r: Math.round(from.r + (to.r - from.r) * amount),
    g: Math.round(from.g + (to.g - from.g) * amount),
    b: Math.round(from.b + (to.b - from.b) * amount),
  };
}

/**
 * The brand color to use as a fill in `mode`: the original if it already
 * stands out from that mode's surfaces, otherwise the smallest mix toward
 * white (dark mode) or black (light mode) that reaches MIN_SURFACE_CONTRAST.
 */
function adjustForMode(rgb: Rgb, mode: ColorMode): Rgb {
  if (surfaceContrast(rgb, mode) >= MIN_SURFACE_CONTRAST) return rgb;

  const target: Rgb =
    mode === "dark" ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
  let low = 0;
  let high = 1;
  // Contrast rises monotonically as we move away from the surfaces, so a
  // binary search finds the smallest mix that passes.
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (surfaceContrast(mix(rgb, target, mid), mode) >= MIN_SURFACE_CONTRAST) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return mix(rgb, target, high);
}

/**
 * Theme values for a brand color in one color mode. Defaults to light mode,
 * where most brand colors are used unchanged.
 */
export function getBrandTheme(
  hex: string | undefined,
  mode: ColorMode = "light"
): BrandTheme | null {
  if (!hex) return null;
  const original = hexToRgb(hex);
  if (!original) return null;

  const rgb = adjustForMode(original, mode);
  const luminance = relativeLuminance(rgb);
  // White text passes 4.5:1 when (L + 0.05) * 4.5 <= 1.05
  const brandForeground = luminance > 0.183 ? "#111111" : "#ffffff";
  const { r, g, b } = rgb;

  return {
    brand: rgb === original ? hex : rgbToHex(rgb),
    brandForeground,
    brandSoft: `rgba(${r}, ${g}, ${b}, ${mode === "dark" ? 0.18 : 0.12})`,
    brandBorder: `rgba(${r}, ${g}, ${b}, ${mode === "dark" ? 0.45 : 0.35})`,
  };
}

/**
 * CSS custom properties for a brand color, ready to spread into a `style`
 * prop on an element with the `brand-theme` class. The class (see
 * app/globals.css) picks the light or dark set and exposes them as
 * `var(--brand)`, `var(--brand-foreground)`, `var(--brand-soft)` and
 * `var(--brand-border)`, falling back to the app theme when there is no
 * brand color.
 */
export function getBrandCssVars(
  hex: string | undefined
): Record<string, string> {
  const light = getBrandTheme(hex, "light");
  const dark = getBrandTheme(hex, "dark");
  if (!light || !dark) return {};
  return {
    "--brand-light": light.brand,
    "--brand-light-foreground": light.brandForeground,
    "--brand-light-soft": light.brandSoft,
    "--brand-light-border": light.brandBorder,
    "--brand-dark": dark.brand,
    "--brand-dark-foreground": dark.brandForeground,
    "--brand-dark-soft": dark.brandSoft,
    "--brand-dark-border": dark.brandBorder,
  };
}
