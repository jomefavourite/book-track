"use client";

import {
  AtSign,
  BookMarked,
  BookOpen,
  Cloud,
  Facebook,
  Globe,
  Instagram,
  Linkedin,
  Music2,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import {
  SOCIAL_PLATFORM_CONFIG,
  isSocialPlatform,
  socialLinkDisplay,
  type SocialLink,
  type SocialPlatform,
} from "@/lib/socialLinks";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";

function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const PLATFORM_ICONS: Record<Exclude<SocialPlatform, "x">, LucideIcon> = {
  instagram: Instagram,
  linkedin: Linkedin,
  tiktok: Music2,
  threads: AtSign,
  bluesky: Cloud,
  youtube: Youtube,
  facebook: Facebook,
  goodreads: BookOpen,
  storygraph: BookMarked,
  website: Globe,
};

export function SocialIcon({
  platform,
  className,
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  if (platform === "x") return <XLogo className={cn("h-4 w-4", className)} />;
  const Icon = PLATFORM_ICONS[platform];
  return <Icon className={cn("h-4 w-4", className)} aria-hidden="true" />;
}

/** Keeps only stored links whose platform this build knows about. */
export function toSocialLinks(
  links: { platform: string; url: string }[] | undefined
): SocialLink[] {
  return (links ?? []).flatMap((link) =>
    isSocialPlatform(link.platform)
      ? [{ platform: link.platform, url: link.url }]
      : []
  );
}

export default function SocialLinksList({
  links,
  isOwnProfile = false,
}: {
  links: SocialLink[];
  /** Owners clicking their own links aren't tracked, so the numbers reflect visitors. */
  isOwnProfile?: boolean;
}) {
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Social links">
      {links.map((link) => {
        const label = SOCIAL_PLATFORM_CONFIG[link.platform].label;
        return (
          <li key={link.platform} className="min-w-0">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              title={`${label}: ${link.url}`}
              onClick={() => {
                if (!isOwnProfile) {
                  trackEvent("social_link_clicked", { platform: link.platform });
                }
              }}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-sm text-foreground transition-colors hover:border-ring hover:bg-muted/60"
            >
              <SocialIcon platform={link.platform} className="shrink-0" />
              <span className="sr-only">{label}: </span>
              <span className="truncate">{socialLinkDisplay(link)}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
