"use client";

import { usePathname } from "next/navigation";
import { LibraryCanvas } from "./library-canvas";

/** The library either side of the page sheet. A classroom's home page draws its own, so this one steps aside. */
export function LibraryBackdrop() {
  // Sheets differ in width, so measure again on every page.
  const pathname = usePathname();
  return (
    <div className="library-backdrop" aria-hidden>
      <LibraryCanvas key={pathname} />
    </div>
  );
}
