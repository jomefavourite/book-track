"use client";

import { Heart } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { SUPPORT_URL } from "@/lib/metadata";
import { cn } from "@/lib/utils";

/**
 * A small "support the creator" card linking to Buy me a malt. Buy me a malt
 * has no embeddable widget, so this links out to the profile page.
 */
export default function SupportCard({
  location,
  className,
}: {
  /** Where the card is shown, sent with the click analytics event. */
  location: string;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="support-card-title"
      className={cn(
        "rounded-xl border border-[#75452d]/20 bg-[#75452d]/[0.06] p-4 dark:border-[#d99a72]/20 dark:bg-[#d99a72]/[0.08]",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#75452d]/10 text-[#75452d] dark:bg-[#d99a72]/15 dark:text-[#d99a72]">
          <Heart className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id="support-card-title"
            className="text-sm font-semibold text-foreground"
          >
            Enjoying BookTrackr?
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            It&apos;s built and run by one person. Buying me a malt helps keep
            it going.
          </p>
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackEvent("support_link_clicked", { location })}
            className="mt-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#75452d] px-3.5 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:ring-1 dark:ring-white/15"
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            Buy me a malt
          </a>
        </div>
      </div>
    </section>
  );
}
