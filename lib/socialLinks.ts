/**
 * Social links readers can show on their public profile.
 *
 * Pure TypeScript — no React or browser APIs — so it can be imported from both
 * client components and Convex functions. The server runs `normalizeSocialLink`
 * on every save, so a stored link is always an https URL on the platform's own
 * site (or any http(s) site for "website").
 */

export const SOCIAL_PLATFORMS = [
  "instagram",
  "x",
  "linkedin",
  "tiktok",
  "threads",
  "bluesky",
  "youtube",
  "facebook",
  "goodreads",
  "storygraph",
  "website",
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type SocialLink = { platform: SocialPlatform; url: string };

/** One link per platform, so this is also the most a profile can show. */
export const MAX_SOCIAL_LINKS = SOCIAL_PLATFORMS.length;
export const MAX_SOCIAL_LINK_LENGTH = 200;

type PlatformConfig = {
  label: string;
  /** Hostnames (without "www.") that count as this platform. Empty = any host. */
  hosts: string[];
  /** Builds a profile URL from a bare handle. Absent = a full link is required. */
  fromHandle?: (handle: string) => string;
  /** Characters allowed in a bare handle. */
  handlePattern?: RegExp;
  placeholder: string;
};

export const SOCIAL_PLATFORM_CONFIG: Record<SocialPlatform, PlatformConfig> = {
  instagram: {
    label: "Instagram",
    hosts: ["instagram.com"],
    fromHandle: (h) => `https://www.instagram.com/${h}`,
    handlePattern: /^[A-Za-z0-9._]{1,30}$/,
    placeholder: "@username or profile link",
  },
  x: {
    label: "X (Twitter)",
    hosts: ["x.com", "twitter.com"],
    fromHandle: (h) => `https://x.com/${h}`,
    handlePattern: /^[A-Za-z0-9_]{1,15}$/,
    placeholder: "@username or profile link",
  },
  linkedin: {
    label: "LinkedIn",
    hosts: ["linkedin.com"],
    fromHandle: (h) => `https://www.linkedin.com/in/${h}`,
    handlePattern: /^[A-Za-z0-9-]{3,100}$/,
    placeholder: "Profile link or username",
  },
  tiktok: {
    label: "TikTok",
    hosts: ["tiktok.com"],
    fromHandle: (h) => `https://www.tiktok.com/@${h}`,
    handlePattern: /^[A-Za-z0-9._]{1,24}$/,
    placeholder: "@username or profile link",
  },
  threads: {
    label: "Threads",
    hosts: ["threads.net", "threads.com"],
    fromHandle: (h) => `https://www.threads.net/@${h}`,
    handlePattern: /^[A-Za-z0-9._]{1,30}$/,
    placeholder: "@username or profile link",
  },
  bluesky: {
    label: "Bluesky",
    hosts: ["bsky.app"],
    fromHandle: (h) => `https://bsky.app/profile/${h}`,
    handlePattern: /^[A-Za-z0-9.-]{3,253}$/,
    placeholder: "name.bsky.social or profile link",
  },
  youtube: {
    label: "YouTube",
    hosts: ["youtube.com"],
    fromHandle: (h) => `https://www.youtube.com/@${h}`,
    handlePattern: /^[A-Za-z0-9._-]{3,30}$/,
    placeholder: "@channel or channel link",
  },
  facebook: {
    label: "Facebook",
    hosts: ["facebook.com", "fb.com"],
    fromHandle: (h) => `https://www.facebook.com/${h}`,
    handlePattern: /^[A-Za-z0-9.]{5,50}$/,
    placeholder: "Username or profile link",
  },
  goodreads: {
    label: "Goodreads",
    hosts: ["goodreads.com"],
    placeholder: "https://www.goodreads.com/user/show/…",
  },
  storygraph: {
    label: "The StoryGraph",
    hosts: ["thestorygraph.com"],
    fromHandle: (h) => `https://app.thestorygraph.com/profile/${h}`,
    handlePattern: /^[A-Za-z0-9._-]{1,40}$/,
    placeholder: "Username or profile link",
  },
  website: {
    label: "Website",
    hosts: [],
    placeholder: "https://yoursite.com",
  },
};

export function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORMS as readonly string[]).includes(value);
}

function hostMatches(hostname: string, hosts: string[]): boolean {
  if (hosts.length === 0) return true;
  const host = hostname.toLowerCase().replace(/^www\./, "");
  return hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

/**
 * Turns what the reader typed (a bare handle, "@handle", "instagram.com/me" or
 * a full link) into a canonical https URL for that platform. Throws a
 * reader-facing message when it can't.
 */
export function normalizeSocialLink(platform: SocialPlatform, raw: string): string {
  const config = SOCIAL_PLATFORM_CONFIG[platform];
  const value = raw.trim();
  if (!value) throw new Error(`Add your ${config.label} link or remove the row.`);
  if (value.length > MAX_SOCIAL_LINK_LENGTH) {
    throw new Error(`That ${config.label} link is too long.`);
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  // "instagram.com/me" has a slash; a bare handle like "me" or
  // "me.bsky.social" doesn't.
  const looksLikeUrl = hasScheme || value.includes("/");

  if (!looksLikeUrl && config.fromHandle && config.handlePattern) {
    const handle = value.replace(/^@/, "");
    if (config.handlePattern.test(handle)) return config.fromHandle(handle);
  }

  let url: URL;
  try {
    url = new URL(hasScheme ? value : `https://${value}`);
  } catch {
    throw new Error(`That doesn't look like a valid ${config.label} link.`);
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`That doesn't look like a valid ${config.label} link.`);
  }
  if (!url.hostname.includes(".") || url.username || url.password) {
    throw new Error(`That doesn't look like a valid ${config.label} link.`);
  }
  if (!hostMatches(url.hostname, config.hosts)) {
    throw new Error(
      `For ${config.label}, use a link from ${config.hosts.join(" or ")}.`
    );
  }
  if (platform !== "website" && (url.pathname === "/" || url.pathname === "")) {
    throw new Error(`Link to your ${config.label} profile, not the home page.`);
  }

  // Platform links are always served over https; upgrade so we never link out
  // over plain http to a known site.
  if (platform !== "website") url.protocol = "https:";
  url.hash = "";
  return url.toString();
}

/** Short text to show next to the icon, e.g. "@reader" or "yoursite.com". */
export function socialLinkDisplay(link: SocialLink): string {
  const config = SOCIAL_PLATFORM_CONFIG[link.platform];
  let url: URL;
  try {
    url = new URL(link.url);
  } catch {
    return config.label;
  }
  if (link.platform === "website") {
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname.replace(/\/$/, "");
    return `${host}${path}`;
  }
  if (link.platform === "goodreads" || link.platform === "linkedin" || link.platform === "facebook") {
    return config.label;
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  if (!last) return config.label;
  let handle = last;
  try {
    handle = decodeURIComponent(last);
  } catch {
    // Leave a malformed escape as-is.
  }
  return `@${handle.replace(/^@/, "")}`;
}
