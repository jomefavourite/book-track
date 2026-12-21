"use client";

import { useQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useUser } from "@clerk/nextjs";
import { useParams, useRouter } from "next/navigation";
import BookForm from "@/components/BookForm";
import { useConvexAuthGate } from "@/lib/useConvexAuthGate";
import { FormPageSkeleton } from "@/components/CommunityCardSkeleton";
import Link from "next/link";
import Navigation from "@/components/Navigation";

export default function EditBookPage({
  resetMode = false,
}: {
  resetMode?: boolean;
}) {
  const params = useParams();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const bookId = params.id as Id<"books">;
  
  const { isAuthenticated } = useConvexAuthGate();

  // "skip" until Convex has the token: signed out, a private book comes back
  // null and the page flashed "not found" before the form.
  const { data: book, isPending } = useQuery(
    convexQuery(
      api.books.getBook,
      isLoaded && user?.id && isAuthenticated ? { bookId } : "skip"
    )
  );

  if (!isLoaded) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-2xl p-3 sm:p-6">
          <FormPageSkeleton fields={5} />
        </div>
      </>
    );
  }

  if (!user) {
    router.push("/sign-in");
    return null;
  }

  if (isPending) {
    return (
      <>
        <Navigation />
        <div className="mx-auto max-w-2xl p-3 sm:p-6">
          <FormPageSkeleton fields={5} />
        </div>
      </>
    );
  }

  if (!book || book === null) {
    return (
      <>
      <Navigation />
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <div className="mb-4 text-lg">Book not found</div>
          <Link
            href="/dashboard"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Go back to dashboard
          </Link>
        </div>
      </div>
      </>
    );
  }

  // Check if user owns the book
  if (book.userId !== user.id) {
    return (
      <>
      <Navigation />
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <div className="mb-4 text-lg">You don&apos;t have permission to edit this book</div>
          <Link
            href="/dashboard"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Go back to dashboard
          </Link>
        </div>
      </div>
      </>
    );
  }

  return <BookForm book={book} resetMode={resetMode} />;
}

