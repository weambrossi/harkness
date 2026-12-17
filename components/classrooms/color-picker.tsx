"use client";

import { useId } from "react";
import { Check, Pipette } from "lucide-react";
import {
  CLASSROOM_COLOR_NAMES,
  colorHex,
  colorLabel,
  isHexColor,
  needsLightInk,
  type ClassroomColor,
} from "@/lib/palette";
import { cn } from "@/lib/utils";

/**
 * Classroom colour: eight palette swatches (native radios) plus a labelled
 * "Custom colour" control backed by the native colour input.
 * Selection is shown by a check mark and ring, and named in text, never by colour alone.
 */
export function ColorPicker({
  name,
  value,
  onChange,
  disabled,
  error,
}: {
  name: string;
  value: ClassroomColor;
  onChange: (c: ClassroomColor) => void;
  disabled?: boolean;
  error?: string;
}) {
  const id = useId();
  const custom = isHexColor(value);
  const errorId = `${id}-error`;

  return (
    <fieldset disabled={disabled} aria-describedby={error ? errorId : undefined} className="min-w-0">
      <legend className="mb-2 text-label text-ink-muted">Colour</legend>

      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {CLASSROOM_COLOR_NAMES.map((c) => {
          const selected = value === c;
          return (
            <label
              key={c}
              className={cn("group flex h-11 w-11 items-center justify-center", disabled ? "cursor-not-allowed" : "cursor-pointer")}
            >
              <input
                type="radio"
                name={name}
                value={c}
                checked={selected}
                onChange={() => onChange(c)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-full border border-black/15 transition-transform duration-150",
                  "group-hover:scale-110 peer-disabled:opacity-50 peer-disabled:group-hover:scale-100",
                  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[5px] peer-focus-visible:outline-focus",
                  selected && "ring-2 ring-ink ring-offset-2 ring-offset-panel",
                )}
                style={{ background: colorHex(c) }}
              >
                {selected && <Check size={18} strokeWidth={3} className="text-sticky-ink" aria-hidden />}
              </span>
              <span className="sr-only">{colorLabel(c)}</span>
            </label>
          );
        })}

        {/* Custom: the native colour input sits over a labelled pill. */}
        <label
          className={cn(
            "relative ml-1 inline-flex h-11 items-center gap-2 rounded-full border px-2 pr-3.5 text-small font-medium text-ink transition-colors duration-150",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
            custom ? "border-ink" : "border-line hover:border-ink-faint",
            disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full border",
              custom ? "border-black/15" : "border-dashed border-ink-faint",
            )}
            style={custom ? { background: value } : undefined}
          >
            {custom ? (
              <Check size={16} strokeWidth={3} className={needsLightInk(value) ? "text-white" : "text-sticky-ink"} />
            ) : (
              <Pipette size={14} strokeWidth={1.75} className="text-ink-muted" />
            )}
          </span>
          Custom colour
          <input
            type="color"
            value={custom ? value : "#3a7bd5"}
            onChange={(e) => onChange(e.target.value.toLowerCase() as ClassroomColor)}
            className="absolute inset-0 h-full w-full cursor-pointer rounded-full opacity-0 disabled:cursor-not-allowed"
          />
        </label>
      </div>

      <p className="mt-1 text-small text-ink-muted" aria-live="polite">
        Selected: <span className="text-ink">{colorLabel(value)}</span>
      </p>

      {error && (
        <p id={errorId} className="mt-2 text-small text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
