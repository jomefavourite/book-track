import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isPublicRoute = createRouteMatcher([
  "/",
  "/public(.*)", // Public books gallery
  "/books(.*)", // Allow viewing public books without auth
  "/sign-in(.*)",
  "/sign-up(.*)",
]);

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/books/new(.*)",
  "/books/:id/edit(.*)",
]);

export default clerkMiddleware(async (auth, request) => {
  // Signed-in readers never need the landing page. Redirect them on the
  // server so the installed PWA (start_url "/") opens straight on the
  // dashboard instead of flashing the landing page while Clerk loads and the
  // client-side redirect in HomePageClient kicks in.
  if (request.nextUrl.pathname === "/") {
    const { userId } = await auth();
    if (userId) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
  }

  // Protect specific routes that require authentication
  if (isProtectedRoute(request)) {
    await auth.protect();
  }
  // Other routes are public (landing page, public books)
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};

