import Link from "next/link";
import { Heart } from "lucide-react";
import { SITE_NAME, SUPPORT_URL } from "@/lib/metadata";

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-6 py-8 text-sm text-muted-foreground lg:flex-row">
        <p>
          © {year} {SITE_NAME}
        </p>
        <nav className="flex items-center gap-5">
          <Link
            href="/live"
            className="flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline"
          >
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            Live Room
          </Link>
          <Link href="/privacy" className="underline-offset-4 hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="underline-offset-4 hover:underline">
            Terms
          </Link>
          <Link href="/sitemap" className="underline-offset-4 hover:underline">
            Sitemap
          </Link>
        </nav>
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-4">
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#75452d] px-3.5 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:ring-1 dark:ring-white/15"
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            Buy me a malt
          </a>
          <p>
            Built by{" "}
            <Link
              href="https://favouritejome.com"
              target="_blank"
              rel="noopener noreferrer author"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Favourite Jome
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
