import Navigation from "@/components/Navigation";
import {
  BookGridSkeleton,
  DiscoverHeading,
  DiscoverStatsSkeleton,
} from "./DiscoverSkeleton";

/**
 * /public is rendered per request, so without this file a tap on Discover
 * held the previous page until the server answered. Next.js prefetches this
 * fallback, so the tap switches to Discover straight away and shows it while
 * the page loads.
 */
export default function Loading() {
  return (
    <>
      <Navigation />
      <div className="mx-auto max-w-6xl px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
        <DiscoverHeading />
        <DiscoverStatsSkeleton />
        <BookGridSkeleton />
      </div>
    </>
  );
}
