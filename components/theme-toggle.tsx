"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useThemeChoice } from "@/components/use-theme-choice";
import type { ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

export const THEME_OPTIONS: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

export function ThemeToggle() {
  const [choice, select] = useThemeChoice();

  return (
    <div role="radiogroup" aria-label="Theme" className="flex gap-1 rounded-full border border-line p-0.5">
      {THEME_OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          aria-label={label}
          title={label}
          onClick={() => select(value)}
          className={cn(
            "flex h-7 flex-1 items-center justify-center rounded-full text-ink-muted transition-colors duration-150",
            choice === value ? "bg-panel-hover text-ink" : "hover:text-ink",
          )}
        >
          <Icon size={16} strokeWidth={1.5} />
        </button>
      ))}
    </div>
  );
}
