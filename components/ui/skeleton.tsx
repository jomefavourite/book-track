import { cn } from "@/lib/utils";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}

/**
 * A text placeholder that takes exactly the space the real text will: the
 * sample text sets the line height and width, but is drawn invisible over a
 * pulsing block. Put it inside an element with the real text classes.
 */
function SkeletonText({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "animate-pulse select-none rounded-md bg-muted text-transparent",
        className
      )}
    >
      {children}
    </span>
  );
}

export { Skeleton, SkeletonText };
