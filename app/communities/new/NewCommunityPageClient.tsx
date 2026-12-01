"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignInButton, useUser } from "@clerk/nextjs";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { ArrowLeft, Clock, Lock, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { trackActionFailed, trackEvent } from "@/lib/analytics";
import { toUserMessage } from "@/lib/errorMessage";
import {
  communityNameError,
  MAX_CREATION_REASON_LENGTH as MAX_REASON_LENGTH,
  MIN_COMMUNITY_NAME_LENGTH,
  MIN_CREATION_REASON_LENGTH as MIN_REASON_LENGTH,
} from "@/lib/communityLimits";
import Navigation from "@/components/Navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormPageSkeleton } from "@/components/CommunityCardSkeleton";
import { Input } from "@/components/ui/input";


export default function NewCommunityPageClient() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [brandColor, setBrandColor] = useState("#111827");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [tiktokUrl, setTiktokUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const reasonLength = reason.trim().length;
  const reasonTooShort = reasonLength < MIN_REASON_LENGTH;

  const { mutateAsync: createCommunity } = useMutation({
    mutationFn: useConvexMutation(api.communities.createCommunity),
    onSuccess: (community: { slug: string; reviewStatus?: string } | null) => {
      if (!community) return;
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.communities.getMyCommunities, {}).queryKey,
      });
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.communities.discoverCommunities, {}).queryKey,
      });
      router.push(`/communities/${community.slug}`);
    },
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    const nameError = communityNameError(name);
    if (nameError) {
      setError(nameError);
      return;
    }
    if (reasonTooShort) {
      setError(
        `Tell us a little more about why you're starting this community (at least ${MIN_REASON_LENGTH} characters).`
      );
      return;
    }
    setIsSubmitting(true);
    setError(null);

    try {
      const created = await createCommunity({
        name,
        description,
        visibility,
        brandColor,
        instagramUrl,
        tiktokUrl,
        websiteUrl,
        reason,
      });
      trackEvent("community_created", {
        visibility,
        review_status: created?.reviewStatus ?? "pending",
        has_social_links: Boolean(
          instagramUrl.trim() || tiktokUrl.trim() || websiteUrl.trim()
        ),
      });
    } catch (caught) {
      trackActionFailed("community_create", caught);
      setIsSubmitting(false);
      setError(toUserMessage(caught, "We couldn't create your community. Please try again."));
    }
  };

  return (
    <>
      <Navigation />
      <main className="mx-auto max-w-3xl p-3 sm:p-6">
        <Button variant="ghost" asChild className="mb-4">
          <Link href="/communities">
            <ArrowLeft className="h-4 w-4" />
            Communities
          </Link>
        </Button>

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground sm:text-4xl">
            Create Community
          </h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            Set up a focused reading community for your readers.
          </p>
        </div>

        {!isLoaded ? (
          <FormPageSkeleton fields={4} />
        ) : !user ? (
          <Card className="p-6 text-center sm:p-10">
            <h2 className="text-xl font-semibold text-foreground">
              Sign in required
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              You need to sign in before creating a community.
            </p>
            <SignInButton mode="modal">
              <Button className="mt-5">Sign In</Button>
            </SignInButton>
          </Card>
        ) : (
          <>
          <div
            role="note"
            className="mb-4 flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
          >
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                New communities are reviewed before they go live
              </p>
              <p className="text-muted-foreground">
                You can set everything up right away: books, schedule and
                branding. Until it&apos;s approved, only you can see it and
                invite links won&apos;t work yet. We&apos;ll email you once
                it&apos;s reviewed, usually within a couple of days.
              </p>
            </div>
          </div>
          <Card className="p-5 sm:p-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-foreground">
                    Community name <span className="text-destructive">(required)</span>
                  </span>
                  <Input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Saturday Readers Club"
                    required
                    minLength={MIN_COMMUNITY_NAME_LENGTH}
                    aria-describedby="name-hint"
                  />
                  <span id="name-hint" className="block text-xs text-muted-foreground">
                    At least {MIN_COMMUNITY_NAME_LENGTH} characters.
                  </span>
                </label>

                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-foreground">
                    Why are you creating this community? <span className="text-destructive">(required)</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Who is it for and what will you read together? Only the
                    BookTrackr team sees this.
                  </span>
                  <textarea
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="e.g. A book club for nurses in Lagos. We read one non-fiction book a month and meet on Saturdays."
                    required
                    minLength={MIN_REASON_LENGTH}
                    maxLength={MAX_REASON_LENGTH}
                    aria-describedby="reason-count"
                    className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-base text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
                  />
                  <span
                    id="reason-count"
                    className="block text-right text-xs text-muted-foreground"
                  >
                    {reasonTooShort
                      ? `${MIN_REASON_LENGTH - reasonLength} more characters needed`
                      : `${reasonLength}/${MAX_REASON_LENGTH}`}
                  </span>
                </label>

                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-foreground">
                    Description
                  </span>
                  <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="A focused group for reading and growing together."
                    className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                </label>

                <div className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium text-foreground">
                    Visibility
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setVisibility("private")}
                      className={`rounded-md border p-4 text-left transition-colors ${
                        visibility === "private"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <Lock className="h-4 w-4" />
                        Private
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Discoverable, but activity and joining are invite-only.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibility("public")}
                      className={`rounded-md border p-4 text-left transition-colors ${
                        visibility === "public"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <Search className="h-4 w-4" />
                        Public
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Discoverable with a public community profile.
                      </span>
                    </button>
                  </div>
                </div>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-foreground">
                    Brand color
                  </span>
                  <div className="flex gap-2">
                    <Input
                      type="color"
                      value={brandColor}
                      onChange={(event) => setBrandColor(event.target.value)}
                      className="w-16 p-1"
                      aria-label="Brand color"
                    />
                    <Input
                      value={brandColor}
                      onChange={(event) => setBrandColor(event.target.value)}
                      placeholder="#111827"
                    />
                  </div>
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-foreground">
                    Instagram <span className="text-muted-foreground">(optional)</span>
                  </span>
                  <Input
                    type="url"
                    value={instagramUrl}
                    onChange={(event) => setInstagramUrl(event.target.value)}
                    placeholder="https://instagram.com/yourcommunity"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-foreground">
                    TikTok <span className="text-muted-foreground">(optional)</span>
                  </span>
                  <Input
                    type="url"
                    value={tiktokUrl}
                    onChange={(event) => setTiktokUrl(event.target.value)}
                    placeholder="https://tiktok.com/@yourcommunity"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-foreground">
                    Website <span className="text-muted-foreground">(optional)</span>
                  </span>
                  <Input
                    type="url"
                    value={websiteUrl}
                    onChange={(event) => setWebsiteUrl(event.target.value)}
                    placeholder="https://yourcommunity.com"
                  />
                </label>
              </div>

              {error && (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" asChild>
                  <Link href="/communities">Cancel</Link>
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Submitting..." : "Create and submit for review"}
                </Button>
              </div>
            </form>
          </Card>
          </>
        )}
      </main>
    </>
  );
}
