"use client";

import Link from "next/link";
import { SignInButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import Navigation from "@/components/Navigation";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import Footer from "@/components/Footer";
import { trackEvent } from "@/lib/analytics";
import {
  Reveal,
  Marquee,
  AvatarStack,
  PublicBooksGrid,
} from "@/components/landing/shared";
import {
  Bell,
  TrendingUp,
  Smartphone,
  PartyPopper,
  ArrowRight,
  Users,
} from "lucide-react";

const MARQUEE_ITEMS = [
  "Atomic Habits · 57%",
  "Things Fall Apart · finished 🎉",
  "Deep Work · day 18 of 20",
  "Purple Hibiscus · 12-day streak",
  "The Alchemist · 3 friends reading",
  "Sapiens · back on track",
  "The Psychology of Money · 81%",
  "Half of a Yellow Sun · new reflection",
];

/** Cycles through the palette for small decorative dots. */
const DOT_COLORS = [
  "bg-coral",
  "bg-sun",
  "bg-leaf",
  "bg-sky",
  "bg-grape",
  "bg-rose",
];

const STREAK_DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const STREAK_DONE = [true, true, true, true, true, false, false];

const CIRCLE_MEMBERS = [
  { name: "Ada", pct: 82, bar: "bg-coral" },
  { name: "Tomi", pct: 74, bar: "bg-sky" },
  { name: "You", pct: 68, bar: "bg-sun" },
  { name: "Kemi", pct: 61, bar: "bg-leaf" },
];

/** Recent pages-per-day for the catch-up tile's mini chart. */
const CATCH_UP_BARS = [10, 14, 0, 0, 8, 16, 16];

const TILE_BASE =
  "group h-full rounded-2xl border p-7 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg";

export default function LandingV3() {
  return (
    <div className="min-h-screen bg-background">
      <PWAInstallBanner />
      <Navigation isLandingPage={true} />

      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        {/* Colour wash behind the hero */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <div className="landing-blob absolute -right-24 -top-32 h-[28rem] w-[28rem] rounded-full bg-coral/25 blur-3xl dark:bg-coral/15" />
          <div
            className="landing-blob absolute right-1/4 top-1/3 h-80 w-80 rounded-full bg-sun/35 blur-3xl dark:bg-sun/10"
            style={{ animationDelay: "-5s" }}
          />
          <div
            className="landing-blob absolute -left-32 bottom-0 h-96 w-96 rounded-full bg-grape/20 blur-3xl dark:bg-grape/20"
            style={{ animationDelay: "-9s" }}
          />
        </div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-6 pb-20 pt-16 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
          <div>
            <p
              className="landing-hero-enter mb-6 inline-flex items-center gap-2 rounded-full border border-coral/20 bg-coral-soft px-4 py-1.5 text-xs font-semibold text-coral-ink"
              style={{ animationDelay: "0ms" }}
            >
              <span className="landing-blink inline-block h-1.5 w-1.5 rounded-full bg-coral" />
              Reading is better with friends
            </p>
            <h1 className="text-5xl font-bold leading-[1.04] tracking-tight text-foreground sm:text-6xl lg:text-[4.25rem]">
              <span
                className="landing-hero-enter block"
                style={{ animationDelay: "100ms" }}
              >
                Finish more books,
              </span>
              <span
                className="landing-hero-enter block pb-1"
                style={{ animationDelay: "250ms" }}
              >
                <span className="landing-gradient-text">together.</span>
              </span>
            </h1>
            <p
              className="landing-hero-enter mt-6 max-w-lg text-lg text-muted-foreground sm:text-xl"
              style={{ animationDelay: "400ms" }}
            >
              Turn any book into a daily plan, keep your streak alive with
              timers and reminders, and share every milestone with the people
              reading alongside you.
            </p>
            <div
              className="landing-hero-enter mt-8 flex flex-wrap items-center gap-4"
              style={{ animationDelay: "550ms" }}
            >
              <SignInButton mode="modal">
                <Button
                  size="lg"
                  className="group bg-coral px-8 text-base text-coral-foreground shadow-lg shadow-coral/25 hover:bg-coral/90"
                  onClick={() =>
                    trackEvent("signup_started", { location: "hero" })
                  }
                >
                  Start reading free
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Button>
              </SignInButton>
              <Button
                variant="ghost"
                size="lg"
                className="text-base hover:bg-grape-soft hover:text-grape-ink"
                asChild
              >
                <Link href="#everything">Explore the app</Link>
              </Button>
            </div>
            <ul
              className="landing-hero-enter mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground"
              style={{ animationDelay: "700ms" }}
            >
              {[
                { label: "Free to start", dot: "bg-leaf" },
                { label: "No credit card", dot: "bg-sky" },
                { label: "Installs like an app", dot: "bg-grape" },
              ].map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>

          {/* Live app mockup */}
          <div className="relative mx-auto w-full max-w-sm">
            <div
              className="landing-hero-enter"
              style={{ animationDelay: "350ms" }}
            >
              <div className="landing-float rounded-2xl border border-border bg-card/95 p-6 shadow-xl shadow-grape/10 backdrop-blur">
                <div className="flex items-start gap-4">
                  {/* Book cover */}
                  <div className="relative flex h-16 w-12 shrink-0 items-end overflow-hidden rounded-md bg-gradient-to-br from-coral via-rose to-grape p-1.5 shadow-md">
                    <span className="absolute inset-y-0 left-1 w-px bg-white/40" />
                    <span className="text-[8px] font-bold uppercase leading-tight text-white">
                      Atomic Habits
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-lg font-semibold text-card-foreground">
                          Atomic Habits
                        </p>
                        <p className="text-sm text-muted-foreground">
                          James Clear
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-leaf-soft px-2.5 py-1 text-xs font-semibold text-leaf-ink">
                        On track
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Day 12 of 21</span>
                    <span className="font-semibold tabular-nums text-card-foreground">
                      57%
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="landing-bar-fill h-full rounded-full bg-gradient-to-r from-coral to-sun"
                      style={{ width: "57%", animationDelay: "800ms" }}
                    />
                  </div>
                </div>

                <div className="mt-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    This week
                  </p>
                  <div className="mt-2 flex gap-2">
                    {STREAK_DAYS.map((d, i) => (
                      <span
                        key={i}
                        className={`landing-dot-on flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${
                          STREAK_DONE[i]
                            ? "bg-leaf text-background"
                            : "border border-dashed border-leaf/40 text-muted-foreground"
                        }`}
                        style={{ animationDelay: `${900 + i * 140}ms` }}
                      >
                        {STREAK_DONE[i] ? "✓" : d}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-3 rounded-xl bg-grape-soft px-4 py-3">
                  <AvatarStack
                    people={["AD", "TM", "KO"]}
                    size="sm"
                    ringClassName="ring-grape-soft"
                  />
                  <p className="text-sm font-medium text-grape-ink">
                    3 friends reading this
                  </p>
                </div>
              </div>

              <div className="landing-toast-loop mx-auto -mt-4 flex w-[88%] items-center gap-3 rounded-xl border border-sun/40 bg-background px-4 py-3 shadow-lg shadow-sun/20">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sun text-night">
                  <PartyPopper className="h-4 w-4" />
                </span>
                <p className="text-sm text-foreground">
                  <span className="font-semibold">Ada</span>
                  {" just finished Chapter 7 — you're next!"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Activity marquee */}
      <div className="border-y border-sun/30 bg-sun-soft py-4 dark:border-grape/25 dark:bg-grape-soft/70">
        <Marquee duration={55}>
          {MARQUEE_ITEMS.map((item, i) => (
            <span
              key={item}
              className="mx-5 flex items-center gap-5 whitespace-nowrap text-sm font-medium text-foreground/75"
            >
              {item}
              <span
                className={`h-1.5 w-1.5 rounded-full ${DOT_COLORS[i % DOT_COLORS.length]}`}
              />
            </span>
          ))}
        </Marquee>
      </div>

      {/* Bento — everything the app does */}
      <section id="everything" className="mx-auto max-w-6xl px-6 py-20">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-coral-ink">
            Everything you need
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Built for momentum
          </h2>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
            Plan realistically, read consistently, and never do it alone.
          </p>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {/* Plans tile — leaf */}
          <Reveal className="sm:col-span-2">
            <div
              className={`${TILE_BASE} border-leaf/20 bg-leaf-soft hover:shadow-leaf/15`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                Plans that fit your life
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Pages or chapters, calendar or fixed days — every book becomes
                realistic daily targets.
              </p>
              <div className="mt-6 grid grid-cols-7 gap-2">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span
                    key={i}
                    className={`flex h-8 items-center justify-center rounded-md text-[10px] font-medium tabular-nums ${
                      i < 9
                        ? "bg-leaf text-background"
                        : i === 9
                          ? "border-2 border-leaf bg-background text-leaf-ink"
                          : "bg-background/70 text-muted-foreground"
                    }`}
                  >
                    {i < 9 ? "✓" : `d${i + 1}`}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-xs font-medium text-leaf-ink">
                9 days done · today: pages 112–124
              </p>
            </div>
          </Reveal>

          {/* Timer tile — coral */}
          <Reveal delay={100}>
            <div
              className={`${TILE_BASE} border-coral/20 bg-coral-soft hover:shadow-coral/15`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                Reading timer
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Focused sessions, saved to your day.
              </p>
              <div className="mt-6 flex justify-center">
                <div className="relative h-24 w-24">
                  <svg viewBox="0 0 36 36" className="h-24 w-24 -rotate-90">
                    <circle
                      cx="18"
                      cy="18"
                      r="16"
                      fill="none"
                      strokeWidth="3"
                      className="stroke-coral/15"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="16"
                      fill="none"
                      strokeWidth="3"
                      strokeLinecap="round"
                      pathLength={100}
                      className="landing-ring stroke-coral"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums text-coral-ink">
                    23:14
                  </span>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Reminders tile — sun */}
          <Reveal delay={200}>
            <div
              className={`${TILE_BASE} border-sun/30 bg-sun-soft hover:shadow-sun/20`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                Daily reminders
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                A gentle push when it&apos;s reading time.
              </p>
              <div className="mt-6 flex justify-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sun shadow-md shadow-sun/30">
                  <Bell className="landing-wiggle h-7 w-7 text-night" />
                </span>
              </div>
              <p className="mt-4 text-center text-xs font-medium text-sun-ink">
                &ldquo;Time to read — 12 pages to stay on track&rdquo;
              </p>
            </div>
          </Reveal>

          {/* Catch-up tile — sky */}
          <Reveal>
            <div
              className={`${TILE_BASE} border-sky/20 bg-sky-soft hover:shadow-sky/15`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                Catch-up insights
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Missed a few days? See exactly how to recover.
              </p>
              <div className="mt-6 flex h-14 items-end gap-1.5">
                {CATCH_UP_BARS.map((pages, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-t-sm ${
                      pages === 0
                        ? "h-1 bg-sky/25"
                        : i >= 5
                          ? "bg-sky"
                          : "bg-sky/45"
                    }`}
                    style={pages ? { height: `${(pages / 16) * 100}%` } : undefined}
                  />
                ))}
              </div>
              <div className="mt-4 flex items-center gap-2.5">
                <TrendingUp className="h-4 w-4 shrink-0 text-sky-ink" />
                <p className="text-sm text-muted-foreground">
                  Read{" "}
                  <span className="font-semibold text-sky-ink">
                    16 pages/day
                  </span>{" "}
                  to finish on time
                </p>
              </div>
            </div>
          </Reveal>

          {/* PWA tile — grape */}
          <Reveal delay={100}>
            <div
              className={`${TILE_BASE} border-grape/20 bg-grape-soft hover:shadow-grape/15`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                Installs like an app
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Add to your home screen or dock — offline-friendly, always a
                tap away.
              </p>
              <div className="mt-6 flex justify-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-grape shadow-md shadow-grape/30">
                  <Smartphone className="h-7 w-7 text-background" />
                </span>
              </div>
            </div>
          </Reveal>

          {/* Public profile tile — rose */}
          <Reveal delay={200} className="sm:col-span-2">
            <div
              className={`${TILE_BASE} border-rose/20 bg-rose-soft hover:shadow-rose/15`}
            >
              <h3 className="text-lg font-semibold text-foreground">
                A reading profile worth sharing
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Make books public, build your reader profile, and let friends
                follow the journey.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background/80 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-rose to-grape text-xs font-semibold text-white">
                    FJ
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-card-foreground">
                      @favourite
                    </p>
                    <p className="text-xs text-muted-foreground">
                      12 books · 5 finished this year
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-rose-ink">
                  booktrackr.app/user/favourite
                </span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Community showcase — the centerpiece */}
      <section className="relative isolate overflow-hidden bg-night text-night-foreground">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <div className="landing-blob absolute -left-20 top-10 h-96 w-96 rounded-full bg-grape/40 blur-3xl" />
          <div
            className="landing-blob absolute -bottom-24 right-0 h-[26rem] w-[26rem] rounded-full bg-coral/25 blur-3xl"
            style={{ animationDelay: "-7s" }}
          />
        </div>

        <div className="mx-auto max-w-6xl px-6 py-24">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <Reveal>
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-sun">
                  <Users className="h-3.5 w-3.5" />
                  Communities
                </p>
                <h2 className="mt-4 text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                  A book club that
                  <br />
                  <span className="landing-gradient-text-warm">
                    actually finishes
                  </span>
                  <br />
                  the book.
                </h2>
                <p className="mt-6 max-w-lg text-lg text-night-foreground/75">
                  Create a community around any book. Everyone reads on the
                  same schedule, sees each other&apos;s progress, and turns
                  solo reading into a running conversation.
                </p>
              </Reveal>
              <Reveal delay={150}>
                <ul className="mt-8 space-y-3 text-night-foreground/85">
                  {[
                    "Shared reading schedules with a weekly rhythm",
                    "Member progress, side by side",
                    "Reflections and highlights on every chapter",
                    "Invite links that bring friends in instantly",
                  ].map((line, i) => (
                    <li key={line} className="flex items-center gap-3">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${DOT_COLORS[i % DOT_COLORS.length]}`}
                      />
                      {line}
                    </li>
                  ))}
                </ul>
                <div className="mt-10 flex flex-wrap items-center gap-4">
                  <SignInButton
                    mode="modal"
                    forceRedirectUrl="/communities/new"
                    signUpForceRedirectUrl="/communities/new"
                  >
                    <Button
                      size="lg"
                      className="bg-sun px-8 font-semibold text-night shadow-lg shadow-sun/20 hover:bg-sun/90"
                      onClick={() => {
                        trackEvent("signup_started", {
                          location: "reading_circle",
                        });
                        trackEvent("community_create_clicked", {
                          source: "landing",
                        });
                      }}
                    >
                      Start a reading circle
                    </Button>
                  </SignInButton>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="group px-4 text-night-foreground hover:bg-white/10 hover:text-night-foreground"
                    asChild
                  >
                    <Link href="/communities">
                      Browse communities
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </Link>
                  </Button>
                </div>
              </Reveal>
            </div>

            <Reveal delay={200}>
              <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-6 shadow-2xl shadow-black/20 backdrop-blur">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold">Deep Work Book Club</p>
                    <p className="text-sm text-night-foreground/60">
                      Week 3 · Chapter 7 of 10
                    </p>
                  </div>
                  <AvatarStack
                    people={["AD", "TM", "KO", "ZB"]}
                    size="sm"
                    ringClassName="ring-night"
                  />
                </div>
                <div className="mt-6 space-y-4">
                  {CIRCLE_MEMBERS.map((m, i) => (
                    <div key={m.name}>
                      <div className="flex justify-between text-sm">
                        <span
                          className={
                            m.name === "You"
                              ? "font-semibold text-sun"
                              : "text-night-foreground/70"
                          }
                        >
                          {m.name}
                        </span>
                        <span className="tabular-nums text-night-foreground/70">
                          {m.pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`landing-bar-fill h-full rounded-full ${m.bar}`}
                          style={{
                            width: `${m.pct}%`,
                            animationDelay: `${300 + i * 180}ms`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-6 rounded-xl border-l-4 border-sun bg-white/10 p-4">
                  <p className="text-sm italic text-night-foreground/90">
                    &ldquo;Chapter 7 changed how I plan my mornings — anyone
                    else trying the shutdown ritual?&rdquo;
                  </p>
                  <p className="mt-2 text-xs font-medium text-night-foreground/60">
                    — Ada · Reflection on Ch. 7
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Public journeys */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <Reveal>
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-leaf-ink">
            <span className="landing-blink inline-block h-1.5 w-1.5 rounded-full bg-leaf" />
            Live now
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Live from the shelves
          </h2>
          <p className="mt-3 text-lg text-muted-foreground">
            Real readers, real progress — public journeys happening right now.
          </p>
        </Reveal>
        <Reveal delay={150} className="mt-10">
          <PublicBooksGrid />
        </Reveal>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-20 sm:px-6">
        <Reveal>
          <div className="landing-cta-gradient relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl px-6 py-20 text-center text-white shadow-2xl shadow-grape/20 sm:py-24">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 -z-10 h-64 w-64 rounded-full bg-sun/40 blur-3xl"
            />
            <h2 className="mx-auto max-w-3xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Your next book deserves a finish date.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-white/85">
              Set the plan, invite a friend, and start tonight — free.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <SignInButton mode="modal">
                <Button
                  size="lg"
                  className="group bg-white px-10 text-base font-semibold text-[oklch(0.3_0.12_290)] shadow-lg shadow-black/15 hover:bg-white/90"
                  onClick={() =>
                    trackEvent("signup_started", { location: "footer_cta" })
                  }
                >
                  Get started free
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Button>
              </SignInButton>
              <Button
                variant="outline"
                size="lg"
                className="border-white/50 bg-transparent text-base text-white hover:bg-white/10 hover:text-white"
                asChild
              >
                <Link href="/public">Browse public journeys</Link>
              </Button>
            </div>
          </div>
        </Reveal>
      </section>

      <Footer />
    </div>
  );
}
