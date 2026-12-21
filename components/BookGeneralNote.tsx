"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { formatDistanceToNow } from "date-fns";
import { Globe, Lock, NotebookPen, Pencil } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { toUserMessage } from "@/lib/errorMessage";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

/**
 * A note about the whole book (themes, quotes, overall thoughts), alongside
 * the per-day reflection notes. Public by default; the owner can make it private.
 */
export default function BookGeneralNote({
  bookId,
  canEdit,
  bookIsPublic,
}: {
  bookId: Id<"books">;
  canEdit: boolean;
  bookIsPublic: boolean;
}) {
  const { toast } = useToast();
  const { authResolved } = useConvexAuthGate();
  const { data: note, isPending } = useQuery(
    convexQuery(
      api.bookNotes.getBookNote,
      authResolved ? { bookId } : "skip"
    )
  );
  const saved = note?.content ?? "";
  const isPrivate = note?.isPrivate ?? false;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const { mutateAsync: saveNote, isPending: isSaving } = useMutation({
    mutationFn: useConvexMutation(api.bookNotes.saveBookNote),
  });
  const { mutateAsync: setPrivacy, isPending: isSettingPrivacy } = useMutation(
    { mutationFn: useConvexMutation(api.bookNotes.setBookNotePrivacy) }
  );

  // Visitors only see a public note that has content; otherwise nothing.
  if (!canEdit && !saved) return null;

  const startEditing = () => {
    setDraft(saved);
    setEditing(true);
  };

  const showError = (title: string, error: unknown) =>
    toast({ title, description: toUserMessage(error), variant: "destructive" });

  const save = async () => {
    try {
      await saveNote({ bookId, content: draft });
      setEditing(false);
    } catch (error) {
      showError("Couldn't save note", error);
    }
  };

  const togglePrivacy = async () => {
    try {
      await setPrivacy({ bookId, isPrivate: !isPrivate });
    } catch (error) {
      showError("Couldn't change who can see this note", error);
    }
  };

  const visibilityText = isPrivate
    ? "Private: only you can see this note."
    : bookIsPublic
      ? "Public: anyone who views this book can read it."
      : "Public: visitors will see it when this book is public. The book is private now, so only you can see it.";

  return (
    <section className="p-4 sm:p-5">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <NotebookPen className="h-4 w-4 shrink-0" />
              Book notes
            </span>
            {canEdit && !isPending && (
              <span
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  isPrivate
                    ? "border-border bg-muted text-muted-foreground"
                    : "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {isPrivate ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Globe className="h-3 w-3" />
                )}
                {isPrivate ? "Private" : "Public"}
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {isPending
              ? "Loading…"
              : canEdit
                ? visibilityText
                : "The reader's thoughts on the whole book."}
            {note?.updatedAt && !editing && (
              <>
                {" "}
                Updated{" "}
                {formatDistanceToNow(note.updatedAt, { addSuffix: true })}.
              </>
            )}
          </p>
        </div>
        {canEdit && !editing && !isPending && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={isPending || isSettingPrivacy}
              onClick={togglePrivacy}
            >
              {isPrivate ? (
                <Globe className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              {isPrivate ? "Make public" : "Make private"}
            </Button>
            {saved && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={startEditing}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            )}
          </div>
        )}
      </div>

      {isPending ? (
        <div className="space-y-2" aria-hidden>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : editing ? (
        <div className="space-y-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={isSaving}
            rows={8}
            autoFocus
            aria-label="Book notes"
            className="min-h-32 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
            placeholder="Key ideas, favourite quotes, characters, overall thoughts…"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={save}
              disabled={isSaving || draft.trim() === saved}
            >
              {isSaving ? "Saving..." : "Save note"}
            </Button>
          </div>
        </div>
      ) : saved ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
          {saved}
        </p>
      ) : (
        <button
          type="button"
          disabled={isPending}
          onClick={startEditing}
          className="w-full rounded-md border border-dashed border-border p-3 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
        >
          Add a note about this book…
        </button>
      )}
    </section>
  );
}
