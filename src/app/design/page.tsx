import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Component sheet" };

/** For development and tests. A real build answers 404 and leaves the sheet out. */
export default async function DesignPage() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_API_MOCKING === "on") {
    const { DesignSheet } = await import("./design-sheet");
    return <DesignSheet />;
  }
  notFound();
}
