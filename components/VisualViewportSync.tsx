"use client";

import { useEffect } from "react";

const TEXT_FIELD_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]';

/**
 * Mirrors the visual viewport (the part of the page not covered by the
 * on-screen keyboard) into CSS variables, so dialogs can size and place
 * themselves above the keyboard:
 *
 *   --vv-height  visible height in px
 *   --vv-top     how far iOS has scrolled the layout viewport to make room
 *
 * When the keyboard opens and a dialog shrinks, the focused field is scrolled
 * back into view so you can see what you're typing.
 */
export default function VisualViewportSync() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    let frame = 0;
    let lastHeight = vv.height;

    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        root.style.setProperty("--vv-height", `${vv.height}px`);
        root.style.setProperty("--vv-top", `${vv.offsetTop}px`);

        const shrank = vv.height < lastHeight;
        lastHeight = vv.height;
        if (!shrank) return;

        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active.matches(TEXT_FIELD_SELECTOR) &&
          active.closest('[role="dialog"]')
        ) {
          active.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
    };

    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  return null;
}
