"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MAX_TAGS_PER_BOOK,
  PRESET_TAGS,
  normalizeTagKey,
  sanitizeTags,
} from "@/lib/bookTags";

type Option = {
  label: string;
  key: string;
  group: "yours" | "suggested" | "create";
};

/**
 * Compact, searchable category picker: chosen categories sit as chips inside a
 * single input-sized field, and a dropdown offers the reader's own categories
 * first, then the presets, plus "Create …" for anything new. Keeps a long
 * vocabulary out of sight until it's needed.
 */
export default function CategoryPicker({
  id,
  value,
  onChange,
  savedCategories = [],
  placeholder,
  kind = "category",
}: {
  id?: string;
  value: string[];
  onChange: (categories: string[]) => void;
  /** The reader's own vocabulary (userTags), listed before the presets. */
  savedCategories?: string[];
  placeholder?: string;
  /** What the values are called in the UI ("Your tags", "Up to 10 tags"). */
  kind?: "category" | "tag";
}) {
  const plural = kind === "tag" ? "tags" : "categories";
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const listId = `${inputId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selectedKeys = useMemo(
    () => new Set(value.map(normalizeTagKey)),
    [value]
  );
  const atLimit = value.length >= MAX_TAGS_PER_BOOK;

  const options = useMemo(() => {
    const term = normalizeTagKey(query);
    const seen = new Set<string>();
    const result: Option[] = [];
    const push = (label: string, group: Option["group"]) => {
      const key = normalizeTagKey(label);
      if (!key || seen.has(key)) return;
      seen.add(key);
      if (term && !key.includes(term)) return;
      result.push({ label, key, group });
    };
    for (const label of savedCategories) push(label, "yours");
    for (const label of PRESET_TAGS) push(label, "suggested");

    // Matches come first so Enter picks "Finance" for "fin"; creating a new
    // category is the last resort.
    const trimmed = query.trim();
    if (trimmed && !seen.has(term)) {
      result.push({ label: trimmed, key: term, group: "create" });
    }
    return result;
  }, [query, savedCategories]);

  // Keep the highlighted row valid as the list changes.
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  // Escape closes the list, not the surrounding dialog. Radix dialogs listen
  // on `document` in the capture phase; a window capture listener runs first.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  const toggle = (label: string) => {
    const key = normalizeTagKey(label);
    if (selectedKeys.has(key)) {
      onChange(value.filter((tag) => normalizeTagKey(tag) !== key));
    } else if (!atLimit) {
      onChange(sanitizeTags([...value, label]));
    }
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };

  const remove = (label: string) => {
    const key = normalizeTagKey(label);
    onChange(value.filter((tag) => normalizeTagKey(tag) !== key));
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      // Never submit the surrounding form from this field.
      event.preventDefault();
      const option = open ? options[activeIndex] : undefined;
      if (option) toggle(option.label);
      else if (query.trim()) toggle(query.trim());
    } else if (event.key === "Backspace" && !query && value.length > 0) {
      remove(value[value.length - 1]);
    }
  };

  const groups: { group: Option["group"]; heading: string | null }[] = [
    { group: "yours", heading: `Your ${plural}` },
    { group: "suggested", heading: "Suggestions" },
    { group: "create", heading: null },
  ];

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <div
        onMouseDown={(event) => {
          // Clicking the padding focuses the text field instead of blurring it.
          if (event.target === event.currentTarget) {
            event.preventDefault();
            inputRef.current?.focus();
            setOpen(true);
          }
        }}
        className={cn(
          "flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 ring-offset-background",
          open && "ring-2 ring-ring ring-offset-2"
        )}
      >
        {value.length === 0 && (
          <Search className="ml-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        {value.map((tag) => (
          <span
            key={normalizeTagKey(tag)}
            className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-2.5 pr-1 text-sm text-foreground"
          >
            {tag}
            <button
              type="button"
              onClick={() => remove(tag)}
              aria-label={`Remove ${tag}`}
              className="rounded-full p-0.5 text-muted-foreground hover:bg-primary/15 hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && options[activeIndex]
              ? `${listId}-${activeIndex}`
              : undefined
          }
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          disabled={atLimit}
          maxLength={30}
          autoComplete="off"
          placeholder={
            atLimit
              ? `Up to ${MAX_TAGS_PER_BOOK} ${plural}`
              : value.length === 0
                ? (placeholder ?? `Search or add a ${kind}`)
                : "Add another"
          }
          className="min-w-[8rem] flex-1 bg-transparent py-0.5 text-base outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed sm:text-sm"
        />
      </div>

      {open && options.length > 0 && (
        <div
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={kind === "tag" ? "Tags" : "Categories"}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {groups.map(({ group, heading }) => {
            const rows = options
              .map((option, index) => ({ option, index }))
              .filter(({ option }) => option.group === group);
            if (rows.length === 0) return null;
            return (
              <div key={group} role="presentation">
                {heading && (
                  <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {heading}
                  </p>
                )}
                {rows.map(({ option, index }) => {
                  const selected = selectedKeys.has(option.key);
                  return (
                    <div
                      key={`${option.group}-${option.key}`}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={selected}
                      // Keep focus in the text field while picking.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => toggle(option.label)}
                      onMouseEnter={() => setActive(index)}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                        index === activeIndex && "bg-accent text-accent-foreground",
                        !selected && atLimit && "pointer-events-none opacity-50"
                      )}
                    >
                      {option.group === "create" ? (
                        <>
                          <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">
                            Create &ldquo;{option.label}&rdquo;
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="flex-1 truncate">{option.label}</span>
                          {selected && <Check className="h-4 w-4 shrink-0" />}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
