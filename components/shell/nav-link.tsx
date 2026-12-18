"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function NavLink({
  href,
  children,
  exact = false,
}: {
  href: string;
  children: ReactNode;
  exact?: boolean;
}) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 shrink-0 items-center gap-2.5 rounded-full px-2 text-body text-ink-muted transition-colors duration-150 hover:bg-panel-hover hover:text-ink",
        active && "bg-panel-hover font-medium text-ink",
      )}
    >
      {children}
    </Link>
  );
}
