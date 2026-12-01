"use client";

import type { CSSProperties, ReactNode } from "react";
import { getBrandCssVars } from "@/lib/brandColor";
import { cn } from "@/lib/utils";

/**
 * Scopes a community's brand color as CSS variables so children can use
 * `var(--brand)`, `var(--brand-foreground)`, `var(--brand-soft)` and
 * `var(--brand-border)`. The `brand-theme` class (app/globals.css) switches
 * between light- and dark-mode variants of the color and falls back to the
 * app theme when no brand color is set, so consumers can style
 * unconditionally.
 */
export default function CommunityThemeProvider({
  brandColor,
  children,
  className,
}: {
  brandColor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("brand-theme", className)}
      style={getBrandCssVars(brandColor) as CSSProperties}
    >
      {children}
    </div>
  );
}
