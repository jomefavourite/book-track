import { Compass } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import BookCardSkeleton from "@/components/BookCardSkeleton";
import { cn } from "@/lib/utils";

/** Discover page title. Shared with loading.tsx so the switch is seamless. */
export function DiscoverHeading() {
  return (
    <div className="mb-5 sm:mb-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
        <Compass className="h-6 w-6 text-muted-foreground sm:h-8 sm:w-8" />
        Discover
      </h1>
      <p className="mt-1 text-sm text-muted-foreground sm:mt-2 sm:text-base">
        See what other readers are tracking and find your next book.
      </p>
    </div>
  );
}

export function DiscoverStatsSkeleton() {
  return (
    <Card className="mb-6 grid grid-cols-3 divide-x divide-border sm:grid-cols-5">
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className={cn(
            "flex flex-col items-center gap-1.5 py-3",
            index > 2 && "hidden sm:flex"
          )}
        >
          <Skeleton className="h-5 w-10" />
          <Skeleton className="h-3 w-14" />
        </div>
      ))}
    </Card>
  );
}

export function BookGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <BookCardSkeleton key={index} />
      ))}
    </div>
  );
}
