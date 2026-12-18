"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, CircleUserRound, Settings } from "lucide-react";
import { THEME_OPTIONS } from "@/components/theme-toggle";
import { useThemeChoice } from "@/components/use-theme-choice";
import { Menu, menuRow } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

const icon = { size: 20, strokeWidth: 1.75, "aria-hidden": true } as const;
const iconButton =
  "flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors duration-150 hover:bg-panel-hover aria-expanded:bg-panel-hover";

/** Bottom row of the sidebar: profile, settings and theme. */
export function SidebarFooter() {
  const onSettings = usePathname() === "/settings";
  return (
    <div className="flex items-center justify-between border-t border-line px-3 py-2">
      {/* v1 has no accounts (docs/SPEC.md), so the profile only says where work is kept. */}
      <Menu label="Profile" side="top" className="w-52" triggerClassName={iconButton} trigger={<CircleUserRound {...icon} />}>
        {() => (
          <div className="px-2 py-1.5">
            <p className="text-body font-medium">Teacher</p>
            <p className="mt-0.5 text-small text-ink-muted">No account needed. Your classrooms are saved on this computer.</p>
          </div>
        )}
      </Menu>
      <Link
        href="/settings"
        aria-label="Settings"
        title="Settings"
        aria-current={onSettings ? "page" : undefined}
        className={cn(iconButton, onSettings && "bg-panel-hover")}
      >
        <Settings {...icon} />
      </Link>
      <ThemeMenu />
    </div>
  );
}

/** Shows the chosen theme's icon; opens a menu to pick another. */
function ThemeMenu() {
  const [choice, select] = useThemeChoice();
  const current = THEME_OPTIONS.find((o) => o.value === choice)!;
  return (
    <Menu
      label={`Theme: ${current.label}`}
      side="top"
      align="end"
      className="w-44"
      triggerClassName={iconButton}
      trigger={<current.Icon {...icon} />}
    >
      {(close) =>
        THEME_OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={choice === value}
            className={menuRow}
            onClick={() => {
              select(value);
              close();
            }}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden />
            <span className="flex-1">{label}</span>
            {choice === value && <Check size={16} strokeWidth={2} aria-hidden />}
          </button>
        ))
      }
    </Menu>
  );
}
