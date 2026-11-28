"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { useMutation } from "convex/react";
import { Camera, Loader2, Plus, TriangleAlert, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SocialIcon } from "@/components/SocialLinks";
import { useToast } from "@/components/ui/use-toast";
import { toUserMessage } from "@/lib/errorMessage";
import { trackActionFailed, trackEvent } from "@/lib/analytics";
import {
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_CONFIG,
  normalizeSocialLink,
  type SocialLink,
  type SocialPlatform,
} from "@/lib/socialLinks";
import { cn } from "@/lib/utils";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

type LinkRow = { id: number; platform: SocialPlatform; value: string };

function errorText(error: unknown): string {
  if (isClerkAPIResponseError(error)) {
    const first = error.errors[0];
    return first?.longMessage || first?.message || "Something went wrong. Please try again.";
  }
  return toUserMessage(error);
}

type EditProfileDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSlug: string;
  socialLinks: SocialLink[];
  /** Called after a save with the profile's (possibly new) slug. */
  onSaved: (slug: string) => void;
  /** Called just before a name change is saved, which can change the slug. */
  onRenameStart?: () => void;
};

export default function EditProfileDialog(props: EditProfileDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {/* Mount the form only while open so every open starts from saved values. */}
      {props.open && <EditProfileForm {...props} />}
    </Dialog>
  );
}

function EditProfileForm({
  onOpenChange,
  currentSlug,
  socialLinks,
  onSaved,
  onRenameStart,
}: EditProfileDialogProps) {
  const { user } = useUser();
  const { toast } = useToast();
  const syncUser = useMutation(api.users.syncUser);
  const updateSocialLinks = useMutation(api.users.updateSocialLinks);
  const formId = useId();

  // Photo
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const previewUrl = useMemo(
    () => (imageFile ? URL.createObjectURL(imageFile) : null),
    [imageFile]
  );
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Name
  const savedFirstName = user?.firstName ?? "";
  const savedLastName = user?.lastName ?? "";
  const [nameUnlocked, setNameUnlocked] = useState(false);
  const [firstName, setFirstName] = useState(savedFirstName);
  const [lastName, setLastName] = useState(savedLastName);
  const [nameConfirmed, setNameConfirmed] = useState(false);
  const nameChanged =
    nameUnlocked &&
    (firstName.trim() !== savedFirstName.trim() ||
      lastName.trim() !== savedLastName.trim());

  // Social links
  const nextRowId = useRef(0);
  const [rows, setRows] = useState<LinkRow[]>(() =>
    socialLinks.map((link) => ({
      id: nextRowId.current++,
      platform: link.platform,
      value: link.url,
    }))
  );
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  // After picking a platform from "Add link", focus that row's input once the
  // menu has closed (the menu would otherwise hand focus back to its trigger).
  const inputRefs = useRef(new Map<number, HTMLInputElement>());
  const focusRowIdRef = useRef<number | null>(null);
  const usedPlatforms = new Set(rows.map((row) => row.platform));
  const availablePlatforms = SOCIAL_PLATFORMS.filter((p) => !usedPlatforms.has(p));

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const displayName = user?.fullName || user?.primaryEmailAddress?.emailAddress?.split("@")[0] || "Reader";
  const shownImage = previewUrl ?? (removeImage || !user?.hasImage ? null : user?.imageUrl);

  const handlePickImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setImageError("Use a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError("That image is over 10 MB. Pick a smaller one.");
      return;
    }
    setImageError(null);
    setRemoveImage(false);
    setImageFile(file);
  };

  const cancelNameChange = () => {
    setNameUnlocked(false);
    setFirstName(savedFirstName);
    setLastName(savedLastName);
    setNameConfirmed(false);
  };

  const addRow = (platform: SocialPlatform) => {
    const id = nextRowId.current++;
    focusRowIdRef.current = id;
    setRows((current) => [...current, { id, platform, value: "" }]);
  };

  const updateRow = (id: number, patch: Partial<LinkRow>) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setRowErrors((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const removeRow = (id: number) => {
    setRows((current) => current.filter((row) => row.id !== id));
    setRowErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const linksChanged = (() => {
    const filled = rows.filter((row) => row.value.trim());
    if (filled.length !== socialLinks.length) return true;
    return filled.some(
      (row, index) =>
        row.platform !== socialLinks[index]?.platform ||
        row.value.trim() !== socialLinks[index]?.url
    );
  })();
  const photoChanged = !!imageFile || (removeImage && !!user?.hasImage);
  const hasChanges = photoChanged || nameChanged || linksChanged;
  const canSave =
    hasChanges && !saving && (!nameChanged || (nameConfirmed && firstName.trim().length > 0));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !canSave) return;
    setFormError(null);

    // Check links before touching anything, so a typo doesn't leave the
    // photo or name half-saved.
    const filledRows = rows.filter((row) => row.value.trim());
    const errors: Record<number, string> = {};
    for (const row of filledRows) {
      try {
        normalizeSocialLink(row.platform, row.value);
      } catch (error) {
        errors[row.id] = toUserMessage(error);
      }
    }
    setRowErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      let slug = currentSlug;

      if (photoChanged || nameChanged) {
        if (imageFile) await user.setProfileImage({ file: imageFile });
        else if (removeImage) await user.setProfileImage({ file: null });

        if (nameChanged) {
          onRenameStart?.();
          await user.update({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
          });
        }

        // Copy the new name/photo from Clerk into Convex now, rather than on
        // the next sign-in. This also moves the profile link when the name
        // changed and updates the creator name on the reader's books.
        const fresh = await user.reload();
        const result = await syncUser({
          name: fresh.fullName ?? undefined,
          email: fresh.primaryEmailAddress?.emailAddress ?? undefined,
          imageUrl: fresh.imageUrl ?? undefined,
        });
        slug = result.slug;
      }

      if (linksChanged) {
        await updateSocialLinks({
          links: filledRows.map((row) => ({ platform: row.platform, value: row.value })),
        });
      }

      const before = new Set(socialLinks.map((link) => link.platform));
      const after = new Set(filledRows.map((row) => row.platform));
      for (const platform of after) {
        if (!before.has(platform)) {
          trackEvent("social_link_added", { platform, total_links: after.size });
        }
      }
      for (const platform of before) {
        if (!after.has(platform)) {
          trackEvent("social_link_removed", { platform, total_links: after.size });
        }
      }
      trackEvent("profile_updated", {
        photo_changed: photoChanged,
        name_changed: nameChanged,
        links_changed: linksChanged,
        total_links: after.size,
      });

      toast({ title: "Profile updated" });
      onSaved(slug);
      onOpenChange(false);
    } catch (error) {
      trackActionFailed("profile_update", error);
      setFormError(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Edit profile</DialogTitle>
        <DialogDescription>
          Your photo, name and links show on your public profile.
        </DialogDescription>
      </DialogHeader>

      <form id={formId} onSubmit={handleSubmit} className="space-y-6">
        {/* Photo */}
        <section className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-muted">
            {shownImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shownImage} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-2xl font-semibold uppercase text-foreground">
                {displayName.charAt(0)}
              </span>
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium text-foreground">Profile photo</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => fileInputRef.current?.click()}
                disabled={saving}
              >
                <Camera className="h-4 w-4" />
                {user?.hasImage || imageFile ? "Change photo" : "Add photo"}
              </Button>
              {(imageFile || (user?.hasImage && !removeImage)) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    if (imageFile) setImageFile(null);
                    else setRemoveImage(true);
                  }}
                >
                  {imageFile ? "Undo" : "Remove"}
                </Button>
              )}
              {removeImage && !imageFile && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => setRemoveImage(false)}
                >
                  Keep current photo
                </Button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              onChange={handlePickImage}
            />
            {imageError ? (
              <p className="text-xs text-destructive">{imageError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">JPG, PNG, WebP or GIF, up to 10 MB.</p>
            )}
          </div>
        </section>

        {/* Name */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-foreground">Name</h3>
            {!nameUnlocked && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-muted-foreground"
                onClick={() => setNameUnlocked(true)}
                disabled={saving}
              >
                Change name
              </Button>
            )}
          </div>

          {!nameUnlocked ? (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              {user?.fullName || <span className="text-muted-foreground">No name set</span>}
            </p>
          ) : (
            <div className="space-y-3">
              <div
                role="alert"
                className="flex gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
              >
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 space-y-1.5">
                  <p className="font-medium">Only change your name if you really need to.</p>
                  <p>
                    Readers and your communities know you by this name. Your
                    profile link is based on it too, so this link will change
                    and anywhere you&apos;ve already shared it will stop working:
                  </p>
                  <p className="break-all font-mono text-xs">/user/{currentSlug}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">First name</span>
                  <Input
                    value={firstName}
                    onChange={(event) => {
                      setFirstName(event.target.value);
                      setNameConfirmed(false);
                    }}
                    maxLength={60}
                    autoComplete="given-name"
                    disabled={saving}
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Last name</span>
                  <Input
                    value={lastName}
                    onChange={(event) => {
                      setLastName(event.target.value);
                      setNameConfirmed(false);
                    }}
                    maxLength={60}
                    autoComplete="family-name"
                    disabled={saving}
                  />
                </label>
              </div>

              {nameChanged && !firstName.trim() && (
                <p className="text-xs text-destructive">Add a first name.</p>
              )}

              {nameChanged && firstName.trim() && (
                <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-2.5">
                  <input
                    type="checkbox"
                    checked={nameConfirmed}
                    onChange={(event) => setNameConfirmed(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-amber-500"
                    disabled={saving}
                  />
                  <span className="text-sm">
                    I understand my profile link will change and old links will stop working.
                  </span>
                </label>
              )}

              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0 text-muted-foreground"
                onClick={cancelNameChange}
                disabled={saving}
              >
                Keep my current name
              </Button>
            </div>
          )}
        </section>

        {/* Social links */}
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-medium text-foreground">Social links</h3>
            <p className="text-xs text-muted-foreground">
              Help other readers find and follow you. Paste a link or type your username.
            </p>
          </div>

          {rows.length > 0 && (
            <ul className="space-y-2">
              {rows.map((row) => {
                const config = SOCIAL_PLATFORM_CONFIG[row.platform];
                const error = rowErrors[row.id];
                return (
                  <li key={row.id} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Select
                        value={row.platform}
                        onValueChange={(value) =>
                          updateRow(row.id, { platform: value as SocialPlatform })
                        }
                        disabled={saving}
                      >
                        <SelectTrigger
                          className="h-10 w-[3.25rem] shrink-0 justify-center gap-1 px-2 sm:w-[10.5rem] sm:justify-between sm:px-3"
                          aria-label="Platform"
                        >
                          <SelectValue>
                            <span className="flex items-center gap-2">
                              <SocialIcon platform={row.platform} className="shrink-0" />
                              <span className="hidden truncate sm:inline">{config.label}</span>
                            </span>
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {SOCIAL_PLATFORMS.filter(
                            (p) => p === row.platform || !usedPlatforms.has(p)
                          ).map((p) => (
                            <SelectItem key={p} value={p}>
                              <span className="flex items-center gap-2">
                                <SocialIcon platform={p} />
                                {SOCIAL_PLATFORM_CONFIG[p].label}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        ref={(node) => {
                          if (node) inputRefs.current.set(row.id, node);
                          else inputRefs.current.delete(row.id);
                        }}
                        value={row.value}
                        onChange={(event) => updateRow(row.id, { value: event.target.value })}
                        placeholder={config.placeholder}
                        aria-label={`${config.label} link or username`}
                        aria-invalid={!!error}
                        className={cn("min-w-0 flex-1", error && "border-destructive")}
                        maxLength={200}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={saving}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 shrink-0 text-muted-foreground"
                        onClick={() => removeRow(row.id)}
                        aria-label={`Remove ${config.label}`}
                        disabled={saving}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    {error && <p className="text-xs text-destructive">{error}</p>}
                  </li>
                );
              })}
            </ul>
          )}

          {availablePlatforms.length > 0 && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild disabled={saving}>
                <Button type="button" variant="outline" size="sm" className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Add link
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-72 w-56 overflow-y-auto"
                onCloseAutoFocus={(event) => {
                  const id = focusRowIdRef.current;
                  if (id === null) return;
                  focusRowIdRef.current = null;
                  event.preventDefault();
                  inputRefs.current.get(id)?.focus();
                }}
              >
                <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">
                  Choose a platform
                </DropdownMenuLabel>
                {availablePlatforms.map((platform) => (
                  <DropdownMenuItem
                    key={platform}
                    onSelect={() => addRow(platform)}
                    className="gap-2"
                  >
                    <SocialIcon platform={platform} />
                    {SOCIAL_PLATFORM_CONFIG[platform].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </section>

        {formError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive">
            {formError}
          </p>
        )}
      </form>

      <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" form={formId} disabled={!canSave} className="gap-1.5">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {nameChanged ? "Save and change name" : "Save"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
