"use client";

import { Check, Plus } from "lucide-react";
import {
  CLASSROOM_COLOR_NAMES,
  colorHex,
  colorLabel,
  isHexColor,
  needsLightInk,
  type ClassroomColor,
} from "@/lib/palette";
import { cn } from "@/lib/utils";

const swatch =
  "flex h-10 w-10 items-center justify-center rounded-full border border-black/10 transition-transform duration-150 hover:scale-105 peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-panel peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-panel";

/** Eight base swatches plus a custom colour (native colour input). */
export function ColorPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: ClassroomColor;
  onChange: (c: ClassroomColor) => void;
}) {
  const custom = isHexColor(value);

  return (
    <div role="radiogroup" aria-label="Classroom colour" className="flex flex-wrap items-center gap-2.5">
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
          <span className={swatch} style={{ background: colorHex(c) }}>
            {value === c && <Check size={16} strokeWidth={2.5} className="text-sticky-ink" />}
            <span className="sr-only">{colorLabel(c)}</span>
          </span>
        </label>
      ))}

      {/* Custom: a hidden radio carries the value; the colour input picks it. */}
      <label className="relative cursor-pointer" title="Custom colour">
        <input
          type="radio"
          name={name}
          value={custom ? value : ""}
          checked={custom}
          onChange={() => {}}
          className="peer sr-only"
          tabIndex={-1}
          aria-hidden
        />
        <span
          aria-hidden
          className={cn(swatch, !custom && "border-dashed border-ink-faint bg-panel")}
          style={custom ? { background: value } : { backgroundImage: "conic-gradient(#ff94c2, #ffe45c, #9fe8c8, #8ec5ff, #c6a8ff, #ff94c2)" }}
        >
          {custom ? (
            <Check size={16} strokeWidth={2.5} className={needsLightInk(value) ? "text-white" : "text-sticky-ink"} />
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-panel">
              <Plus size={14} strokeWidth={2.5} className="text-ink" />
            </span>
          )}
        </span>
        <input
          type="color"
          aria-label={custom ? `Custom colour, ${value}` : "Pick a custom colour"}
          value={custom ? value : "#3a7bd5"}
          onChange={(e) => onChange(e.target.value.toLowerCase() as ClassroomColor)}
          className="absolute inset-0 h-full w-full cursor-pointer rounded-full opacity-0"
        />
      </label>
      {custom && <span className="font-mono text-small text-ink-muted">{value.toUpperCase()}</span>}
    </div>
  );
}
