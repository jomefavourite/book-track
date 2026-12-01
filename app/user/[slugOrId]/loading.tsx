import Navigation from "@/components/Navigation";
import { ProfileSkeleton } from "@/components/CommunityCardSkeleton";

/**
 * Profiles are rendered per request. This fallback is prefetched, so tapping
 * Profile switches pages straight away and shows the skeleton while it loads.
 */
export default function Loading() {
  return (
    <>
      <Navigation />
      <div className="mx-auto max-w-6xl p-6">
        <ProfileSkeleton />
      </div>
    </>
  );
}
