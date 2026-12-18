"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the page every couple of seconds while background work is running. */
export function RefreshWhile({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
