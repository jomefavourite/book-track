"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { BookOpenText, Check, Copy, Share2, Timer } from "lucide-react";
import type { Doc } from "@/convex/_generated/dataModel";
import { formatTimerDuration } from "@/lib/dateUtils";
import { dayIconFor, type ResolvedDayLabel } from "@/lib/scheduleDayType";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import ReflectionNoteEditor from "./ReflectionNoteEditor";
import { CommunityScheduleNoteCallout } from "./CommunityScheduleNote";

// Day detail content shown inside a Dialog by the calendar and fixed days
// views: status, planned pages, stop page, reflection note and timer.
export interface DayDetailModalProps {
  day: Date;
  session: Doc<"readingSessions"> | undefined;
  plannedPages: number;
  plannedChapter: number;
  isRead: boolean;
  isMissed: boolean;
  isNonReadingDay: boolean;
  dayLabel: ResolvedDayLabel;
  scheduleNote?: string;
  canEdit: boolean;
  isActionPending: boolean;
  onReadToggle: () => Promise<void>;
  onMissedToggle: () => Promise<void>;
  chapterMode: boolean;
  chapterOnlyMode: boolean;
  useChapterDropdown: boolean;
  chapterMax?: number;
  chapterValue: string;
  onChapterChange: (value: string) => void;
  onChapterSelect: (value: string) => void;
  onChapterBlur: () => void;
  inputValue: string;
  maxStopPage?: number;
  pagesReadToday: number;
  onInputChange: (value: string) => void;
  onInputBlur: () => void;
  reflectionNote?: string;
  onReflectionNoteSave: (note: string) => Promise<void>;
  onTimerOpen?: () => void;
  savedTimerDurationSec?: number;
  autoFocusStopPage?: boolean;
}

export function formatPageCount(count: number) {
  return `${count} ${count === 1 ? "page" : "pages"}`;
}

async function copyTextToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to the legacy copy path for restricted mobile browsers.
    }
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "");
  textArea.style.position = "fixed";
  textArea.style.left = "-999999px";
  document.body.appendChild(textArea);
  textArea.select();

  try {
    if (!document.execCommand("copy")) {
      throw new Error("Copy command failed");
    }
  } finally {
    document.body.removeChild(textArea);
  }
}

export default function DayDetailModal({
  day,
  plannedPages,
  plannedChapter,
  isRead,
  isMissed,
  isNonReadingDay,
  dayLabel,
  scheduleNote,
  canEdit,
  isActionPending,
  onReadToggle,
  onMissedToggle,
  chapterMode,
  chapterOnlyMode,
  useChapterDropdown,
  chapterMax,
  chapterValue,
  onChapterChange,
  onChapterSelect,
  onChapterBlur,
  inputValue,
  maxStopPage,
  pagesReadToday,
  onInputChange,
  onInputBlur,
  reflectionNote,
  onReflectionNoteSave,
  onTimerOpen,
  savedTimerDurationSec,
  autoFocusStopPage = false,
}: DayDetailModalProps) {
  const [copiedNote, setCopiedNote] = useState(false);
  const stopPageInputRef = useRef<HTMLInputElement>(null);

  // When opened by checking a day off, put the cursor in the stop page input
  // with its value selected, so typing replaces the suggested page.
  useEffect(() => {
    if (!autoFocusStopPage || !isRead) return;
    const frame = requestAnimationFrame(() => {
      stopPageInputRef.current?.focus();
      stopPageInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocusStopPage, isRead]);
  const copiedResetTimeoutRef = useRef<number | null>(null);
  const savedNoteText = reflectionNote?.trim() ?? "";

  useEffect(
    () => () => {
      if (copiedResetTimeoutRef.current !== null) {
        window.clearTimeout(copiedResetTimeoutRef.current);
      }
    },
    []
  );

  const handleCopyNote = async () => {
    if (!savedNoteText) return;

    try {
      await copyTextToClipboard(savedNoteText);
      setCopiedNote(true);

      if (copiedResetTimeoutRef.current !== null) {
        window.clearTimeout(copiedResetTimeoutRef.current);
      }
      copiedResetTimeoutRef.current = window.setTimeout(() => {
        setCopiedNote(false);
        copiedResetTimeoutRef.current = null;
      }, 2000);
    } catch {
      toast({
        title: "Could not copy note",
        description: "Please select and copy the note manually.",
        variant: "destructive",
      });
    }
  };

  const handleShareNote = async () => {
    if (!savedNoteText) return;

    if (typeof navigator.share !== "function") {
      toast({
        title: "Sharing is not supported",
        description: "Use Copy to share this note manually.",
        variant: "destructive",
      });
      return;
    }

    try {
      await navigator.share({ text: savedNoteText });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "name" in error &&
        error.name === "AbortError"
      ) {
        return;
      }

      toast({
        title: "Could not share note",
        description: "Please try again or use Copy instead.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-6">
      <DialogHeader>
        <DialogTitle className="text-2xl text-foreground">
          {format(day, "EEEE, MMMM d, yyyy")}
        </DialogTitle>
        <DialogDescription className="text-muted-foreground">
          {isRead
            ? "Marked as read"
            : isMissed
              ? "Marked as missed"
              : isNonReadingDay
                ? `${dayLabel.name} day — nothing to log`
                : dayLabel.behavior === "flex"
                  ? `${dayLabel.name} day — read to catch up`
                  : "Not yet recorded"}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {/* Status Section */}
        {isNonReadingDay ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            {(() => {
              const Icon = dayIconFor(dayLabel.icon, dayLabel.behavior);
              return <Icon className="h-5 w-5 shrink-0" />;
            })()}
            This day is set to {dayLabel.name.toLowerCase()} in the community
            schedule. There is nothing to mark as read or missed.
          </div>
        ) : (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-foreground">Status</h3>
          <div className="flex gap-4">
            {/* Read Checkbox */}
            {!isMissed && (
              <button
                onClick={() => {
                  void onReadToggle();
                }}
                disabled={!canEdit || isActionPending}
                className={`flex h-12 w-12 flex-col items-center justify-center gap-1 rounded-lg border-2 transition-all ${
                  isRead
                    ? "border-green-600 bg-green-600 text-white dark:border-green-500 dark:bg-green-500"
                    : "border-input bg-background text-foreground"
                } ${
                  canEdit
                    ? "active:scale-95 cursor-pointer hover:border-green-600 dark:hover:border-green-500"
                    : "cursor-not-allowed opacity-50"
                }`}
                aria-label={isRead ? "Mark as unread" : "Mark as read"}
              >
                {isRead ? (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                ) : (
                  <svg
                    className="h-6 w-6 text-muted-foreground opacity-30"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
                <span
                  className={`text-xs font-medium ${isRead ? "text-white" : "text-foreground"}`}
                >
                  Read
                </span>
              </button>
            )}

            {/* Missed Checkbox - only real reading days can be "missed" */}
            {!isRead && dayLabel.behavior === "reading" && (
              <button
                onClick={() => {
                  void onMissedToggle();
                }}
                disabled={!canEdit || isActionPending}
                className={`flex h-12 w-12 flex-col items-center justify-center gap-1 rounded-lg border-2 transition-all ${
                  isMissed
                    ? "border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500"
                    : "border-input bg-background text-foreground"
                } ${
                  canEdit
                    ? "active:scale-95 cursor-pointer hover:border-red-600 dark:hover:border-red-500"
                    : "cursor-not-allowed opacity-50"
                }`}
                aria-label={isMissed ? "Mark as not missed" : "Mark as missed"}
              >
                {isMissed ? (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                ) : (
                  <svg
                    className="h-6 w-6 text-muted-foreground opacity-30"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                )}
                <span
                  className={`text-xs font-medium ${isMissed ? "text-white" : "text-foreground"}`}
                >
                  Missed
                </span>
              </button>
            )}
          </div>
        </div>
        )}

        {scheduleNote ? (
          <CommunityScheduleNoteCallout note={scheduleNote} />
        ) : null}

        {/* Pages Section */}
        {!isNonReadingDay && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">
              {chapterOnlyMode ? "Target Chapter" : "Planned Pages"}
            </label>
            <div className="rounded-lg border border-input bg-muted px-4 py-2 text-lg font-semibold text-foreground">
              {chapterOnlyMode
                ? `Chapter ${plannedChapter}`
                : formatPageCount(plannedPages)}
            </div>
          </div>

          {isRead && (
            <div className="space-y-3">
              {chapterMode && !chapterOnlyMode ? (
                <>
                  <div className="flex gap-3">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        Chapter
                      </label>
                      {useChapterDropdown && chapterMax ? (
                        <select
                          value={chapterValue}
                          onChange={(e) => {
                            onChapterSelect(e.target.value);
                          }}
                          disabled={!canEdit}
                          className="h-14 w-full rounded-md border border-input bg-background px-4 text-lg font-semibold text-foreground"
                        >
                          {Array.from(
                            { length: chapterMax },
                            (_, index) => index + 1
                          ).map((chapter) => (
                            <option
                              key={chapter}
                              value={chapter}
                            >
                              Chapter {chapter}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          type="number"
                          inputMode="numeric"
                          value={chapterValue}
                          onChange={(e) => onChapterChange(e.target.value)}
                          onBlur={onChapterBlur}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            }
                          }}
                          disabled={!canEdit}
                          min="1"
                          className="h-14 w-full px-4 text-lg font-semibold"
                          placeholder="Chapter number"
                        />
                      )}
                    </div>
                    <div className="w-28 shrink-0">
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        Stop Page
                      </label>
                      <Input
                        ref={stopPageInputRef}
                        type="number"
                        value={inputValue}
                        onChange={(e) => onInputChange(e.target.value)}
                        onBlur={onInputBlur}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        disabled={!canEdit}
                        min="0"
                        max={maxStopPage}
                        className="h-14 w-full px-4 text-lg font-semibold"
                        placeholder="Stop"
                      />
                    </div>
                  </div>
                  <p className="text-sm font-medium text-muted-foreground">
                    Pages read today: {pagesReadToday}
                  </p>
                </>
              ) : (
                <>
                  {chapterMode && (
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        Chapter
                      </label>
                      {useChapterDropdown && chapterMax ? (
                        <select
                          value={chapterValue}
                          onChange={(e) => {
                            onChapterSelect(e.target.value);
                          }}
                          disabled={!canEdit}
                          className="w-full rounded-md border border-input bg-background px-4 py-3 text-lg font-semibold text-foreground"
                        >
                          {Array.from(
                            { length: chapterMax },
                            (_, index) => index + 1
                          ).map((chapter) => (
                            <option
                              key={chapter}
                              value={chapter}
                            >
                              Chapter {chapter}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          type="number"
                          inputMode="numeric"
                          value={chapterValue}
                          onChange={(e) => onChapterChange(e.target.value)}
                          onBlur={onChapterBlur}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            }
                          }}
                          disabled={!canEdit}
                          min="1"
                          className="w-full px-4 py-3 text-lg font-semibold"
                          placeholder="Chapter number"
                        />
                      )}
                    </div>
                  )}
                  {!chapterOnlyMode && (
                    <div>
                      <label className="mb-1 block text-sm font-medium text-foreground">
                        Stopped at Page
                      </label>
                      <Input
                        ref={stopPageInputRef}
                        type="number"
                        value={inputValue}
                        onChange={(e) => onInputChange(e.target.value)}
                        onBlur={onInputBlur}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        disabled={!canEdit}
                        min="0"
                        max={maxStopPage}
                        className="w-full px-4 py-3 text-lg font-semibold"
                        placeholder="Enter page"
                      />
                      <p className="mt-2 text-sm font-medium text-muted-foreground">
                        Pages read today: {pagesReadToday}
                      </p>
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">
                  Reflection Note
                </label>
                {savedNoteText && (
                  <p className="whitespace-pre-wrap rounded-md border border-input bg-muted p-3 text-sm text-foreground">
                    {savedNoteText}
                  </p>
                )}
                {canEdit && (
                  <div
                    className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3"
                    role="group"
                    aria-label="Reflection note actions"
                  >
                    <ReflectionNoteEditor
                      dayLabel={format(day, "MMMM d, yyyy")}
                      note={reflectionNote}
                      canEdit={canEdit}
                      onSave={onReflectionNoteSave}
                      trigger={
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={
                            savedNoteText
                              ? "Edit reflection note"
                              : "Add reflection note"
                          }
                          className="h-auto min-h-16 w-full flex-col gap-1 px-2 py-2 text-xs [&_svg]:size-5"
                        >
                          <BookOpenText />
                          <span>Note</span>
                        </Button>
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!savedNoteText}
                      onClick={() => void handleCopyNote()}
                      aria-label={
                        copiedNote
                          ? "Reflection note copied"
                          : "Copy reflection note"
                      }
                      className="h-auto min-h-16 w-full flex-col gap-1 px-2 py-2 text-xs [&_svg]:size-5"
                    >
                      {copiedNote ? <Check /> : <Copy />}
                      <span aria-live="polite">
                        {copiedNote ? "Copied" : "Copy"}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!savedNoteText}
                      onClick={() => void handleShareNote()}
                      aria-label="Share reflection note"
                      className="h-auto min-h-16 w-full flex-col gap-1 px-2 py-2 text-xs [&_svg]:size-5"
                    >
                      <Share2 />
                      <span>Share</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {isMissed && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center dark:border-red-800 dark:bg-red-950">
              <p className="text-sm font-medium text-red-800 dark:text-red-200">
                This day was marked as missed
              </p>
            </div>
          )}
        </div>
        )}

        {/* Timer Section */}
        {canEdit && !isRead && !isMissed && !isNonReadingDay && (
          <div>
            <h3 className="mb-2 text-sm font-semibold text-foreground">
              Reading Timer
            </h3>
            <button
              onClick={onTimerOpen}
              className="flex w-full items-center gap-2 rounded-lg border border-input px-4 py-3 text-sm font-medium text-foreground hover:bg-accent"
            >
              <Timer className="h-5 w-5" />
              {savedTimerDurationSec
                ? `Timer: ${formatTimerDuration(savedTimerDurationSec)}`
                : "Set Timer"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
