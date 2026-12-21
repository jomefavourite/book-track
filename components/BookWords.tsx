"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { BookA, Globe, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { toUserMessage } from "@/lib/errorMessage";
import { trackEvent } from "@/lib/analytics";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

/** Kept in sync with MAX_WORD_LENGTH / MAX_MEANING_LENGTH in convex/bookWords.ts */
const MAX_WORD_LENGTH = 100;
const MAX_MEANING_LENGTH = 2_000;

const TEXTAREA_CLASS =
  "min-h-20 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm";

const sameWord = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Words the reader found interesting in a book, each with an optional meaning.
 * They share the book's visibility: public book ⇒ anyone can read them. Only
 * the owner (`canEdit`) can add, edit or delete.
 */
export default function BookWords({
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
  const { data: words = [], isPending } = useQuery(
    convexQuery(
      api.bookWords.getWordsForBook,
      authResolved ? { bookId } : "skip"
    ),
  );
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const wordInputRef = useRef<HTMLInputElement>(null);

  const { mutateAsync: addWord, isPending: isAdding } = useMutation({
    mutationFn: useConvexMutation(api.bookWords.addWord),
  });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = word.trim();
    if (!trimmed) return;
    const existing = words.find((saved) => sameWord(saved.word, trimmed));
    if (existing) {
      toast({
        title: `"${existing.word}" is already saved`,
        description: "Edit it below to change its meaning.",
      });
      return;
    }
    try {
      await addWord({ bookId, word: trimmed, meaning });
      trackEvent("book_word_saved", { hasMeaning: Boolean(meaning.trim()) });
      setWord("");
      setMeaning("");
      wordInputRef.current?.focus();
    } catch (error) {
      toast({
        title: "Couldn't save word",
        description: toUserMessage(error),
        variant: "destructive",
      });
    }
  };

  return (
    <section className="p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <BookA className="h-4 w-4 shrink-0" />
            Words
          </span>
          {words.length > 0 && (
            <span className="rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              {words.length}
            </span>
          )}
          {canEdit && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                bookIsPublic
                  ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-border bg-muted text-muted-foreground"
              }`}
            >
              {bookIsPublic ? (
                <Globe className="h-3 w-3" />
              ) : (
                <Lock className="h-3 w-3" />
              )}
              {bookIsPublic ? "Public" : "Private"}
            </span>
          )}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {!canEdit
            ? "Words the reader found interesting in this book."
            : bookIsPublic
              ? "Save words you find interesting in this book. Adding a meaning is optional. This book is public, so anyone who views it or your profile can see them."
              : "Save words you find interesting in this book. Adding a meaning is optional. This book is private, so only you can see them. They become public if you make the book public."}
        </p>
      </div>

      {canEdit && (
        <form
          onSubmit={save}
          className="space-y-2 rounded-md border border-border bg-muted/30 p-3"
        >
          <Input
            ref={wordInputRef}
            value={word}
            onChange={(event) => setWord(event.target.value)}
            maxLength={MAX_WORD_LENGTH}
            disabled={isAdding}
            placeholder="Word or phrase"
            aria-label="Word"
            autoComplete="off"
            className="text-base sm:text-sm"
          />
          <textarea
            value={meaning}
            onChange={(event) => setMeaning(event.target.value)}
            maxLength={MAX_MEANING_LENGTH}
            disabled={isAdding}
            rows={2}
            aria-label="Meaning (optional)"
            placeholder="Meaning (optional)"
            className={TEXTAREA_CLASS}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              className="gap-1.5"
              disabled={isAdding || !word.trim()}
            >
              <Plus className="h-3.5 w-3.5" />
              {isAdding ? "Saving..." : "Save word"}
            </Button>
          </div>
        </form>
      )}

      <div className={canEdit ? "mt-4" : undefined}>
        {isPending ? (
          <div className="space-y-3" aria-hidden>
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : words.length > 0 ? (
          <ul className="divide-y divide-border">
            {words.map((saved) => (
              <WordItem
                key={saved._id}
                word={saved}
                otherWords={words}
                canEdit={canEdit}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
            {canEdit
              ? "No words saved yet."
              : "The reader hasn't saved any words from this book."}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * One saved word, with inline edit and delete for its owner (`canEdit`). Used
 * on the book's Words tab and on the profile's Words tab. `otherWords` (same
 * book) is used to stop a rename into a duplicate.
 */
export function WordItem({
  word,
  otherWords = [],
  canEdit,
}: {
  word: Doc<"bookWords">;
  otherWords?: Doc<"bookWords">[];
  canEdit: boolean;
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draftWord, setDraftWord] = useState("");
  const [draftMeaning, setDraftMeaning] = useState("");

  const { mutateAsync: updateWord, isPending: isUpdating } = useMutation({
    mutationFn: useConvexMutation(api.bookWords.updateWord),
  });
  const { mutateAsync: deleteWord, isPending: isDeleting } = useMutation({
    mutationFn: useConvexMutation(api.bookWords.deleteWord),
  });

  const startEditing = () => {
    setDraftWord(word.word);
    setDraftMeaning(word.meaning ?? "");
    setConfirmingDelete(false);
    setEditing(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = draftWord.trim();
    if (!trimmed) return;
    const duplicate = otherWords.find(
      (other) => other._id !== word._id && sameWord(other.word, trimmed),
    );
    if (duplicate) {
      toast({
        title: `"${duplicate.word}" is already saved`,
        variant: "destructive",
      });
      return;
    }
    try {
      await updateWord({
        wordId: word._id,
        word: trimmed,
        meaning: draftMeaning,
      });
      setEditing(false);
    } catch (error) {
      toast({
        title: "Couldn't update word",
        description: toUserMessage(error),
        variant: "destructive",
      });
    }
  };

  const remove = async () => {
    try {
      await deleteWord({ wordId: word._id });
    } catch (error) {
      toast({
        title: "Couldn't delete word",
        description: toUserMessage(error),
        variant: "destructive",
      });
    }
  };

  if (editing) {
    return (
      <li className="py-3 first:pt-1 last:pb-0">
        <form onSubmit={save} className="space-y-2">
          <Input
            value={draftWord}
            onChange={(event) => setDraftWord(event.target.value)}
            maxLength={MAX_WORD_LENGTH}
            disabled={isUpdating}
            aria-label="Word"
            autoComplete="off"
            autoFocus
            className="text-base sm:text-sm"
          />
          <textarea
            value={draftMeaning}
            onChange={(event) => setDraftMeaning(event.target.value)}
            maxLength={MAX_MEANING_LENGTH}
            disabled={isUpdating}
            rows={2}
            aria-label="Meaning (optional)"
            placeholder="Meaning (optional)"
            className={TEXTAREA_CLASS}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing(false)}
              disabled={isUpdating}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isUpdating ||
                !draftWord.trim() ||
                (draftWord.trim() === word.word &&
                  draftMeaning.trim() === (word.meaning ?? ""))
              }
            >
              {isUpdating ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="group flex items-start gap-3 py-3 first:pt-1 last:pb-0">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold text-foreground">
          {word.word}
        </p>
        {word.meaning ? (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
            {word.meaning}
          </p>
        ) : !canEdit ? null : (
          <button
            type="button"
            onClick={startEditing}
            className="mt-0.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Add meaning
          </button>
        )}
      </div>
      {!canEdit ? null : confirmingDelete ? (
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5"
            onClick={() => setConfirmingDelete(false)}
            disabled={isDeleting}
          >
            Keep
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-8 px-2.5"
            onClick={remove}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : "Delete"}
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            onClick={startEditing}
            aria-label={`Edit "${word.word}"`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmingDelete(true)}
            aria-label={`Delete "${word.word}"`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </li>
  );
}
