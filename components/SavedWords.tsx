"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import { BookA, ChevronRight, Globe, Lock, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { WordItem } from "@/components/BookWords";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";

type SavedWord = FunctionReturnType<
  typeof api.bookWords.getProfileWords
>[number];

type BookGroup = {
  bookId: SavedWord["bookId"];
  bookName: string;
  bookAuthor?: string;
  bookIsArchived: boolean;
  bookIsPublic: boolean;
  words: SavedWord[];
};

/**
 * A reader's saved words, grouped by book (most recently added to first). The
 * reader sees all of theirs and can edit them; visitors see only words saved
 * on public books.
 */
export default function SavedWords({
  profileUserId,
  isOwnProfile,
}: {
  profileUserId: string;
  isOwnProfile: boolean;
}) {
  const { authResolved } = useConvexAuthGate();
  const { data: words = [], isPending } = useQuery(
    convexQuery(
      api.bookWords.getProfileWords,
      authResolved ? { profileUserId } : "skip"
    ),
  );
  const [search, setSearch] = useState("");

  const groups = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const matches = term
      ? words.filter(
          (word) =>
            word.word.toLocaleLowerCase().includes(term) ||
            word.meaning?.toLocaleLowerCase().includes(term) ||
            word.bookName.toLocaleLowerCase().includes(term),
        )
      : words;

    // `words` is newest first, so groups come out ordered by latest word.
    const byBook = new Map<string, BookGroup>();
    for (const word of matches) {
      let group = byBook.get(word.bookId);
      if (!group) {
        group = {
          bookId: word.bookId,
          bookName: word.bookName,
          bookAuthor: word.bookAuthor,
          bookIsArchived: word.bookIsArchived,
          bookIsPublic: word.bookIsPublic,
          words: [],
        };
        byBook.set(word.bookId, group);
      }
      group.words.push(word);
    }
    return [...byBook.values()];
  }, [words, search]);

  const bookCount = useMemo(
    () => new Set(words.map((word) => word.bookId)).size,
    [words],
  );

  if (isPending) {
    return (
      <div className="space-y-3" aria-hidden>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (words.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-2 p-8 text-center">
        <BookA className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">No words yet</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {isOwnProfile
            ? "Open a book and use the Words tab to save words you find interesting while reading. They'll all show up here."
            : "This reader hasn't shared any saved words yet."}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-muted-foreground">
          <p>
            {words.length} {words.length === 1 ? "word" : "words"} from{" "}
            {bookCount} {bookCount === 1 ? "book" : "books"}
          </p>
          {isOwnProfile && (
            <p className="text-xs">
              Words on public books are public. Words on private books are only
              visible to you.
            </p>
          )}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search words"
            aria-label="Search saved words"
            className="pl-9 text-base sm:text-sm"
          />
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
          No saved words match &ldquo;{search.trim()}&rdquo;.
        </p>
      ) : (
        groups.map((group) => (
          <Card key={group.bookId} className="p-0">
            <Link
              href={`/books/${group.bookId}?view=words`}
              className="flex items-center gap-3 border-b border-border px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">
                  {group.bookName}
                </p>
                {(group.bookAuthor || group.bookIsArchived) && (
                  <p className="truncate text-xs text-muted-foreground">
                    {[
                      group.bookAuthor,
                      group.bookIsArchived ? "Archived" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
              {isOwnProfile &&
                (group.bookIsPublic ? (
                  <Globe
                    className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-label="Public"
                  />
                ) : (
                  <Lock
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                    aria-label="Private"
                  />
                ))}
              <span className="shrink-0 rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">
                {group.words.length}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
            <ul className="divide-y divide-border px-4 py-1 sm:px-5">
              {group.words.map((word) => (
                <WordItem
                  key={word._id}
                  word={word}
                  canEdit={isOwnProfile}
                  otherWords={words.filter(
                    (other) => other.bookId === word.bookId,
                  )}
                />
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}
