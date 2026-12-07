import type { Metadata } from "next";
import DashboardPageClient from "./DashboardPageClient";
import { createPageMetadata } from "@/lib/metadata";

// Rendered per request so the client can read ?tab= during the server render
// (see useSearchParams in node_modules/next/dist/docs).
export const dynamic = "force-dynamic";

export const metadata: Metadata = createPageMetadata({
  title: "My Books",
  description: "Manage your reading plans, active books, and archived books.",
  path: "/dashboard",
  noIndex: true,
});

export default function Dashboard() {
  return <DashboardPageClient />;
}
