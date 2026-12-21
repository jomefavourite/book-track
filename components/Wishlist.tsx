"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { format } from "date-fns";
import {
  BookmarkPlus,
  CalendarPlus,
  Check,
  ExternalLink,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { toUserMessage } from "@/lib/errorMessage";
import { trackActionFailed, trackEvent } from "@/lib/analytics";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

type WishlistItem = Doc<"wishlistBooks">;
type Filter = "all" | "toGet" | "owned";

const MONTHS = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: format(new Date(2000, index, 1), "MMMM"),
}));

/** Same colour-per-title idea as the reading plan's book spines. */
function coverColor(title: string) {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return `oklch(0.68 0.12 ${hash % 360})`;
}

function linkHost(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}

const TEXTAREA_CLASS =
  "flex w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm";

/**
 * Books a reader would like to get or read some day. Undated, unlike the
 * reading plan; "Add to reading plan" moves a book over. Visitors see only
 * public items, read-only.
 */
export default function Wishlist({
  profileUserId,
  isOwnProfile,
}: {
  profileUserId: string;
  isOwnProfile: boolean;
}) {
  const { authResolved } = useConvexAuthGate();
  const { data: items = [], isPending } = useQuery({
    ...convexQuery(
      api.wishlist.getWishlist,
      authResolved && profileUserId ? { profileUserId } : "skip"
    ),
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<WishlistItem | "new" | null>(null);
  const [moving, setMoving] = useState<WishlistItem | null>(null);

  const ownedCount = items.filter((item) => item.isOwned).length;
  const visible = useMemo(
    () =>
      items.filter((item) =>
        filter === "all"
          ? true
          : filter === "owned"
            ? item.isOwned
            : !item.isOwned
      ),
    [items, filter]
  );

  return (
    <section aria-labelledby="wishlist-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="wishlist-heading"
            className="flex items-center gap-2 text-lg font-semibold text-foreground"
          >
            <BookmarkPlus className="h-5 w-5 text-muted-foreground" />
            Wishlist
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isOwnProfile
              ? "Books you'd like to get or read some day."
              : "Books this reader would like to get or read some day."}
          </p>
        </div>
        {isOwnProfile && (
          <Button
            size="sm"
            className="h-8 shrink-0 gap-1.5 rounded-full"
            onClick={() => setEditing("new")}
          >
            <Plus className="h-4 w-4" />
            Add book
          </Button>
        )}
      </div>

      {isPending ? (
        <div className="space-y-2" aria-hidden>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <BookmarkPlus className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">
            Your wishlist is empty
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Keep track of books you hear about and want to get or read later.
            When you&apos;re ready, move one into your reading plan.
          </p>
          {isOwnProfile && (
            <Button
              size="sm"
              variant="outline"
              className="mt-2 gap-1.5"
              onClick={() => setEditing("new")}
            >
              <Plus className="h-4 w-4" />
              Add a book
            </Button>
          )}
        </Card>
      ) : (
        <>
          <div
            role="radiogroup"
            aria-label="Filter wishlist"
            className="mb-3 flex flex-wrap gap-1.5"
          >
            {(
              [
                { value: "all", label: "All", count: items.length },
                {
                  value: "toGet",
                  label: "To get",
                  count: items.length - ownedCount,
                },
                { value: "owned", label: "Have it", count: ownedCount },
              ] as { value: Filter; label: string; count: number }[]
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={filter === option.value}
                onClick={() => setFilter(option.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  filter === option.value
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                {option.label}
                <span className="tabular-nums opacity-70">{option.count}</span>
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
              {filter === "owned"
                ? "Nothing marked as “have it” yet."
                : "You have every book on this list."}
            </p>
          ) : (
            <Card className="divide-y divide-border p-0">
              {visible.map((item) => (
                <WishlistRow
                  key={item._id}
                  item={item}
                  isOwner={isOwnProfile}
                  onEdit={() => setEditing(item)}
                  onMove={() => setMoving(item)}
                />
              ))}
            </Card>
          )}
        </>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null && (
          <WishlistDialog
            key={editing === "new" ? "new" : editing._id}
            item={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={moving !== null}
        onOpenChange={(open) => {
          if (!open) setMoving(null);
        }}
      >
        {moving && (
          <MoveToPlanDialog
            key={moving._id}
            item={moving}
            onClose={() => setMoving(null)}
          />
        )}
      </Dialog>
    </section>
  );
}

function WishlistRow({
  item,
  isOwner,
  onEdit,
  onMove,
}: {
  item: WishlistItem;
  isOwner: boolean;
  onEdit: () => void;
  onMove: () => void;
}) {
  const { toast } = useToast();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const setOwned = useMutation({
    mutationFn: useConvexMutation(api.wishlist.setWishlistBookOwned),
  });
  const remove = useMutation({
    mutationFn: useConvexMutation(api.wishlist.deleteWishlistBook),
  });

  const fail = (title: string, action: string, error: unknown) => {
    trackActionFailed(action, error);
    toast({ title, description: toUserMessage(error), variant: "destructive" });
  };

  const toggleOwned = async () => {
    try {
      await setOwned.mutateAsync({ id: item._id, isOwned: !item.isOwned });
      if (!item.isOwned) trackEvent("wishlist_book_owned");
    } catch (error) {
      fail("Couldn't update the book", "wishlist_owned", error);
    }
  };

  const confirmDelete = async () => {
    try {
      await remove.mutateAsync({ id: item._id });
      trackEvent("wishlist_book_deleted");
    } catch (error) {
      fail("Couldn't remove the book", "wishlist_delete", error);
    }
  };

  return (
    <div className="flex items-start gap-3 p-3 sm:p-4">
      <span
        aria-hidden="true"
        className="relative flex h-14 w-10 shrink-0 items-end justify-center overflow-hidden rounded-[3px] text-xs font-bold uppercase text-white shadow-sm"
        style={{ backgroundColor: coverColor(item.title) }}
      >
        <span className="absolute inset-y-0 left-0 w-[3px] bg-black/15" />
        <span className="mb-1">{item.title.trim().charAt(0)}</span>
      </span>

      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold leading-snug text-foreground">
          {item.title}
        </p>
        {item.author && (
          <p className="truncate text-xs text-muted-foreground">
            {item.author}
          </p>
        )}
        {item.note && (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">
            {item.note}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {item.isOwned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <Check className="h-3 w-3" />
              Have it
            </span>
          )}
          {isOwner && !item.isPublic && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
              <Lock className="h-2.5 w-2.5" />
              Private
            </span>
          )}
          {item.link && (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex max-w-full items-center gap-1 truncate text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              <ExternalLink className="h-3 w-3 shrink-0" />
              <span className="truncate">{linkHost(item.link)}</span>
            </a>
          )}
        </div>
      </div>

      {isOwner &&
        (confirmingDelete ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5"
              onClick={() => setConfirmingDelete(false)}
              disabled={remove.isPending}
            >
              Keep
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-8 px-2.5"
              onClick={confirmDelete}
              disabled={remove.isPending}
            >
              {remove.isPending ? "Removing..." : "Remove"}
            </Button>
          </div>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground"
                aria-label={`Actions for ${item.title}`}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onMove}>
                <CalendarPlus className="mr-2 h-4 w-4" />
                Add to reading plan
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={toggleOwned}
                disabled={setOwned.isPending}
              >
                {item.isOwned ? (
                  <Undo2 className="mr-2 h-4 w-4" />
                ) : (
                  <Check className="mr-2 h-4 w-4" />
                )}
                {item.isOwned ? "Mark as not got yet" : "I have it"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => setConfirmingDelete(true)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ))}
    </div>
  );
}

function WishlistDialog({
  item,
  onClose,
}: {
  item: WishlistItem | null;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [author, setAuthor] = useState(item?.author ?? "");
  const [link, setLink] = useState(item?.link ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [isOwned, setIsOwned] = useState(item?.isOwned ?? false);
  const [isPublic, setIsPublic] = useState(item?.isPublic ?? true);
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: useConvexMutation(api.wishlist.addWishlistBook),
  });
  const update = useMutation({
    mutationFn: useConvexMutation(api.wishlist.updateWishlistBook),
  });
  const busy = add.isPending || update.isPending;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const fields = {
      title,
      author: author || undefined,
      link: link || undefined,
      note: note || undefined,
      isOwned,
      isPublic,
    };
    try {
      if (item) {
        await update.mutateAsync({ id: item._id, ...fields });
      } else {
        await add.mutateAsync(fields);
        trackEvent("wishlist_book_added", {
          has_link: Boolean(link.trim()),
          is_owned: isOwned,
          is_public: isPublic,
        });
      }
      onClose();
    } catch (err) {
      trackActionFailed(item ? "wishlist_update" : "wishlist_add", err);
      setError(toUserMessage(err));
    }
  };

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{item ? "Edit wishlist book" : "Add to wishlist"}</DialogTitle>
        <DialogDescription>
          A book you&apos;d like to get or read some day.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="wish-title" className="text-sm font-medium">
            Title
          </label>
          <Input
            id="wish-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Half of a Yellow Sun"
            maxLength={200}
            required
            autoFocus={!item}
            className="text-base sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="wish-author" className="text-sm font-medium">
            Author{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            id="wish-author"
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
            placeholder="Chimamanda Ngozi Adichie"
            maxLength={200}
            className="text-base sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="wish-link" className="text-sm font-medium">
            Where to get it{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            id="wish-link"
            // Not type="url": the browser would reject "amazon.com/…", which
            // the server happily turns into https://amazon.com/….
            type="text"
            inputMode="url"
            autoComplete="off"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://…"
            maxLength={2000}
            className="text-base sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="wish-note" className="text-sm font-medium">
            Note{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id="wish-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Recommended by Ada · saw it on a podcast…"
            className={TEXTAREA_CLASS}
          />
        </div>

        <div className="space-y-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border p-2.5">
            <input
              type="checkbox"
              checked={isOwned}
              onChange={(event) => setIsOwned(event.target.checked)}
              className="h-4 w-4 accent-foreground"
            />
            <span className="text-sm">
              I already have it
              <span className="block text-xs text-muted-foreground">
                Got a copy, just haven&apos;t read it yet.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border p-2.5">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(event) => setIsPublic(event.target.checked)}
              className="h-4 w-4 accent-foreground"
            />
            <span className="text-sm">
              Show on my public profile
              <span className="block text-xs text-muted-foreground">
                Visitors only see books you make public.
              </span>
            </span>
          </label>
        </div>

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !title.trim()}>
            {item ? "Save" : "Add to wishlist"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function MoveToPlanDialog({
  item,
  onClose,
}: {
  item: WishlistItem;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, index) => currentYear + index);
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const move = useMutation({
    mutationFn: useConvexMutation(api.wishlist.moveWishlistBookToPlan),
  });

  const handleMove = async () => {
    setError(null);
    try {
      await move.mutateAsync({ id: item._id, year, month: month ?? undefined });
      trackEvent("wishlist_book_moved_to_plan", {
        years_ahead: year - currentYear,
        has_month: month !== null,
      });
      toast({
        title: `Added to your ${year} reading plan`,
        description: `"${item.title}" is planned for ${
          month ? `${MONTHS[month - 1].label} ${year}` : `any time in ${year}`
        } and off your wishlist.`,
      });
      onClose();
    } catch (err) {
      trackActionFailed("wishlist_move_to_plan", err);
      setError(toUserMessage(err));
    }
  };

  return (
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>Add to reading plan</DialogTitle>
        <DialogDescription>
          Pick when you want to read &ldquo;{item.title}&rdquo;. It moves from
          your wishlist into your plan.
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Month</span>
          <Select
            value={month === null ? "any" : String(month)}
            onValueChange={(value) =>
              setMonth(value === "any" ? null : Number(value))
            }
          >
            <SelectTrigger aria-label="Month">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any time</SelectItem>
              {MONTHS.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Year</span>
          <Select
            value={String(year)}
            onValueChange={(value) => setYear(Number(value))}
          >
            <SelectTrigger aria-label="Year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
        <Button type="button" variant="outline" onClick={onClose} disabled={move.isPending}>
          Cancel
        </Button>
        <Button type="button" onClick={handleMove} disabled={move.isPending}>
          <CalendarPlus className="h-4 w-4" />
          {move.isPending ? "Adding..." : "Add to plan"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
