"use client";

import { Check } from "lucide-react";
import { CLASSROOM_COLOR_NAMES, colorHex, colorLabel, type ClassroomColor } from "@/lib/palette";

/** Exactly the 8 palette swatches; no custom colours (DESIGN "Classroom palette"). */
export function ColorPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: ClassroomColor;
  onChange: (c: ClassroomColor) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Classroom colour" className="flex flex-wrap gap-2">
      {CLASSROOM_COLOR_NAMES.map((c) => (
        <label key={c} className="cursor-pointer" title={colorLabel(c)}>
          <input
            type="radio"
            name={name}
            value={c}
            checked={value === c}
            onChange={() => onChange(c)}
            className="peer sr-only"
          />
          <span
            className="flex h-9 w-9 items-center justify-center rounded-sm border border-black/10 transition-transform duration-150 peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-panel peer-focus-visible:ring-2 peer-focus-visible:ring-focus"
            style={{ background: colorHex(c) }}
          >
            {value === c && <Check size={16} strokeWidth={2} className="text-sticky-ink" />}
            <span className="sr-only">{colorLabel(c)}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
