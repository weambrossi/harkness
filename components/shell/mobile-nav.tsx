"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

/**
 * Phone-width navigation: a slim top bar, and the full nav in a drawer.
 * Built on the native <dialog>, so focus is trapped, Escape closes it, the
 * page behind is inert, and focus returns to the menu button on close.
 */
export function MobileNav({ wordmark, children }: { wordmark: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  // Close after navigating (tapping a link in the drawer).
  useEffect(() => {
    setOpen(false); // eslint-disable-line react-hooks/set-state-in-effect -- route change is an external event
  }, [pathname]);

  // Keep the page from scrolling behind the open drawer.
  useEffect(() => {
    if (!open) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-panel/90 px-4 backdrop-blur md:hidden [padding-top:env(safe-area-inset-top)]">
        {wordmark}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-panel-hover"
        >
          <Menu size={22} strokeWidth={2} />
        </button>
      </header>

      <dialog
        ref={ref}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
        className="drawer m-0 ml-auto h-dvh max-h-none w-[min(86vw,320px)] max-w-none border-l border-line bg-panel p-0 text-ink backdrop:bg-black/40 md:hidden"
      >
        <div className="flex h-full flex-col [padding-bottom:env(safe-area-inset-bottom)]">
          <div className="flex h-14 shrink-0 items-center justify-between px-4">
            <span className="text-label text-ink-muted">Menu</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-panel-hover"
            >
              <X size={22} strokeWidth={2} />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
