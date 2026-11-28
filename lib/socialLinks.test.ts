import { describe, it, expect } from "vitest";
import { normalizeSocialLink, socialLinkDisplay } from "./socialLinks";

describe("normalizeSocialLink", () => {
  it("builds a profile URL from a bare or @ handle", () => {
    expect(normalizeSocialLink("instagram", "@book.lover")).toBe(
      "https://www.instagram.com/book.lover"
    );
    expect(normalizeSocialLink("x", "reader_1")).toBe("https://x.com/reader_1");
    expect(normalizeSocialLink("tiktok", "@reads")).toBe(
      "https://www.tiktok.com/@reads"
    );
    expect(normalizeSocialLink("bluesky", "me.bsky.social")).toBe(
      "https://bsky.app/profile/me.bsky.social"
    );
  });

  it("accepts full links and links without a scheme", () => {
    expect(normalizeSocialLink("x", "https://twitter.com/reader")).toBe(
      "https://twitter.com/reader"
    );
    expect(normalizeSocialLink("instagram", "instagram.com/me")).toBe(
      "https://instagram.com/me"
    );
    expect(
      normalizeSocialLink("linkedin", "https://www.linkedin.com/in/jane-doe/")
    ).toBe("https://www.linkedin.com/in/jane-doe/");
  });

  it("upgrades platform links to https and drops the fragment", () => {
    expect(normalizeSocialLink("instagram", "http://instagram.com/me#top")).toBe(
      "https://instagram.com/me"
    );
  });

  it("rejects links to a different site than the platform", () => {
    expect(() =>
      normalizeSocialLink("instagram", "https://evil.example/instagram.com")
    ).toThrow("For Instagram, use a link from instagram.com.");
    expect(() =>
      normalizeSocialLink("x", "https://notx.com/reader")
    ).toThrow();
  });

  it("rejects non-http schemes", () => {
    expect(() => normalizeSocialLink("website", "javascript:alert(1)")).toThrow();
    expect(() => normalizeSocialLink("website", "ftp://site.com/a")).toThrow();
  });

  it("rejects a platform's home page", () => {
    expect(() => normalizeSocialLink("instagram", "https://instagram.com/")).toThrow(
      /profile/
    );
  });

  it("requires a full link where handles don't map to a URL", () => {
    expect(() => normalizeSocialLink("goodreads", "jane")).toThrow();
    expect(
      normalizeSocialLink("goodreads", "goodreads.com/user/show/123-jane")
    ).toBe("https://goodreads.com/user/show/123-jane");
  });

  it("accepts any http(s) site for website", () => {
    expect(normalizeSocialLink("website", "mysite.com")).toBe("https://mysite.com/");
    expect(normalizeSocialLink("website", "http://blog.example.org/books")).toBe(
      "http://blog.example.org/books"
    );
  });

  it("rejects empty input", () => {
    expect(() => normalizeSocialLink("x", "   ")).toThrow();
  });
});

describe("socialLinkDisplay", () => {
  it("shows a handle for handle-based platforms", () => {
    expect(
      socialLinkDisplay({ platform: "x", url: "https://x.com/reader" })
    ).toBe("@reader");
    expect(
      socialLinkDisplay({ platform: "tiktok", url: "https://www.tiktok.com/@reads" })
    ).toBe("@reads");
  });

  it("shows host and path for websites", () => {
    expect(
      socialLinkDisplay({ platform: "website", url: "https://www.mysite.com/" })
    ).toBe("mysite.com");
  });

  it("falls back to the platform name", () => {
    expect(
      socialLinkDisplay({
        platform: "goodreads",
        url: "https://www.goodreads.com/user/show/1",
      })
    ).toBe("Goodreads");
  });
});
