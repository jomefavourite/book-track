"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { SignInButton, useUser } from "@clerk/nextjs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { Lock, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { trackActionFailed, trackEvent } from "@/lib/analytics";
import Navigation from "@/components/Navigation";
import CommunityThemeProvider from "@/components/CommunityThemeProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type InvitePreview = {
  community: {
    name: string;
    description?: string;
    visibility: "public" | "private";
    memberCount: number;
    brandColor?: string;
    logoUrl?: string | null;
  };
  roleToGrant: "admin" | "moderator" | "member";
  isActive: boolean;
  isAwaitingReview?: boolean;
  isExpired: boolean;
  isUsedUp: boolean;
};

export default function JoinCommunityPageClient() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoaded } = useUser();
  const [error, setError] = useState<string | null>(null);

  const { data: invite, isPending } = useQuery({
    ...convexQuery(api.communities.getInvitePreview, { token }),
    enabled: !!token,
  });

  const preview = invite as InvitePreview | null | undefined;

  const { mutateAsync: acceptInvite, isPending: acceptPending } = useMutation({
    mutationFn: useConvexMutation(api.communities.acceptInvite),
    onSuccess: (result: { slug: string; alreadyMember?: boolean }) => {
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.communities.getMyCommunities, {}).queryKey,
      });
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.communities.discoverCommunities, {}).queryKey,
      });
      router.push(`/communities/${result.slug}`);
    },
  });

  return (
    <CommunityThemeProvider brandColor={preview?.community.brandColor}>
      <Navigation />
      <main className="mx-auto flex min-h-[70vh] max-w-2xl items-center p-3 sm:p-6">
        {isPending || !isLoaded ? (
          <Card className="w-full space-y-4 p-6 sm:p-10" aria-hidden="true">
            <div className="flex items-center gap-3">
              <Skeleton className="h-14 w-14 shrink-0 rounded-lg" />
              <Skeleton className="h-7 w-1/2" />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-10 w-full rounded-md" />
          </Card>
        ) : !preview ? (
          <Card className="w-full p-6 text-center sm:p-10">
            <h1 className="text-2xl font-bold text-foreground">
              Invite not found
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This invite may have been removed or typed incorrectly.
            </p>
          </Card>
        ) : preview.isAwaitingReview ? (
          <Card className="w-full p-6 text-center sm:p-10">
            <h1 className="text-2xl font-bold text-foreground">
              {preview.community.name} isn&apos;t open yet
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This community is still being reviewed by the BookTrackr team.
              Your invite will work once it&apos;s approved, so try this link
              again soon.
            </p>
          </Card>
        ) : !preview.isActive ? (
          <Card className="w-full p-6 text-center sm:p-10">
            <h1 className="text-2xl font-bold text-foreground">
              Invite unavailable
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This invite is no longer active.
            </p>
          </Card>
        ) : (
          <Card className="w-full overflow-hidden p-6 sm:p-8">
            <div className="flex items-center gap-3">
              {preview.community.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.community.logoUrl}
                  alt={`${preview.community.name} logo`}
                  className="h-14 w-14 rounded-lg border-2 object-cover"
                  style={{ borderColor: "var(--brand)" }}
                />
              )}
              <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium capitalize text-muted-foreground">
                {preview.community.visibility === "private" && <Lock className="h-3 w-3" />}
                {preview.community.visibility}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-bold text-foreground">
              Join {preview.community.name}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {preview.community.description ||
                "Accept this invite to join the reading community."}
            </p>

            <div className="mt-6 text-sm text-muted-foreground">
              <div className="rounded-md border border-border p-3">
                <Users className="mb-2 h-4 w-4" />
                <p className="font-medium text-foreground">
                  {preview.community.memberCount.toLocaleString()} members
                </p>
                <p className="capitalize">
                  You will join as {preview.roleToGrant}.
                </p>
              </div>
            </div>

            {error && (
              <p className="mt-5 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            )}

            {!user ? (
              <SignInButton
                mode="modal"
                forceRedirectUrl={`/join/${token}`}
                signUpForceRedirectUrl={`/join/${token}`}
              >
                <Button
                  className="mt-6 w-full"
                  style={{
                    backgroundColor: "var(--brand)",
                    color: "var(--brand-foreground)",
                  }}
                >
                  Sign In to Accept Invite
                </Button>
              </SignInButton>
            ) : (
              <Button
                className="mt-6 w-full"
                style={{
                  backgroundColor: "var(--brand)",
                  color: "var(--brand-foreground)",
                }}
                disabled={acceptPending}
                onClick={async () => {
                  if (acceptPending) return;
                  setError(null);
                  try {
                    const result = await acceptInvite({ token });
                    trackEvent("invite_accepted", {
                      already_member: Boolean(result.alreadyMember),
                      visibility: preview.community.visibility,
                    });
                  } catch (caught) {
                    trackActionFailed("invite_accept", caught);
                    setError(
                      caught instanceof Error
                        ? caught.message
                        : "Unable to accept invite."
                    );
                  }
                }}
              >
                {acceptPending ? "Joining..." : "Accept Invite"}
              </Button>
            )}
          </Card>
        )}
      </main>
    </CommunityThemeProvider>
  );
}
