"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Check, ListChecks, Plus, Search, Trash2, X } from "lucide-react";
import { saveItemsAction } from "@/app/actions/learner";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form";
import { classDayLabel, ITEM_COUNT, READINGS, readingById, readingLabel, readingsByDay } from "@/lib/course/syllabus";
import { itemForReading, type ExamItem } from "@/lib/exam/items";
import { CLASSROOM_COLORS } from "@/lib/palette";
import { cn } from "@/lib/utils";

const COLORS = Object.values(CLASSROOM_COLORS);
const newId = () => Math.random().toString(36).slice(2, 10);

type SaveState = "saved" | "saving" | "error";

/** The student's 8 exam items: pick from the syllabus or write your own, in your order. Autosaves. */
export function ItemsEditor({ initial }: { initial: ExamItem[] }) {
  const [items, setItems] = useState<ExamItem[]>(initial);
  const [save, setSave] = useState<{ state: SaveState; error?: string }>({
    state: "saved",
  });
  const [picking, setPicking] = useState(initial.length === 0);
  const [, startTransition] = useTransition();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSave({ state: "saving" });
    const t = setTimeout(() => {
      startTransition(async () => {
        const res = await saveItemsAction(items.filter((i) => i.title.trim()));
        setSave(res.ok ? { state: "saved" } : { state: "error", error: res.error });
      });
    }, 600);
    return () => clearTimeout(t);
  }, [items]);

  const update = (id: string, patch: Partial<ExamItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const move = (index: number, by: -1 | 1) =>
    setItems((xs) => {
      const next = [...xs];
      const [it] = next.splice(index, 1);
      next.splice(index + by, 0, it);
      return next;
    });

  const full = items.length >= ITEM_COUNT;
  const used = new Set(items.flatMap((i) => i.readingIds));

  /** Tick a reading: it becomes an item. Untick: its item goes (or it leaves a multi-reading item). */
  const toggleReading = (readingId: string) =>
    setItems((xs) => {
      if (xs.some((x) => x.readingIds.includes(readingId))) {
        return xs
          .map((x) =>
            x.readingIds.includes(readingId) && x.readingIds.length > 1
              ? {
                  ...x,
                  readingIds: x.readingIds.filter((r) => r !== readingId),
                }
              : x,
          )
          .filter((x) => !(x.readingIds.length === 1 && x.readingIds[0] === readingId));
      }
      if (xs.length >= ITEM_COUNT) return xs;
      return [...xs, itemForReading(readingId, newId())];
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between text-small text-ink-muted">
        <span>
          <span className={cn("font-medium", items.length === ITEM_COUNT ? "text-ink" : "")}>{items.length}</span> of {ITEM_COUNT} items
        </span>
        <span aria-live="polite" className={save.state === "error" ? "text-danger" : ""}>
          {save.state === "saving" ? "Saving…" : save.state === "error" ? save.error : "Saved"}
        </span>
      </div>

      {picking ? (
        <ReadingPicker
          used={used}
          count={items.length}
          full={full}
          onToggle={toggleReading}
          onOwn={() => {
            setItems((xs) => [...xs, { id: newId(), readingIds: [], title: "", note: "" }]);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : (
        <div className="flex gap-2">
          <Button onClick={() => setPicking(true)}>
            <ListChecks size={16} strokeWidth={1.5} /> Choose readings
          </Button>
          {!full && (
            <Button onClick={() => setItems((xs) => [...xs, { id: newId(), readingIds: [], title: "", note: "" }])}>
              <Plus size={16} strokeWidth={1.5} /> Your own topic
            </Button>
          )}
        </div>
      )}

      {items.length > 0 && (
        <ol className="flex flex-col gap-4">
          {items.map((item, index) => (
            <ItemCard
              key={item.id}
              item={item}
              index={index}
              count={items.length}
              onChange={(patch) => update(item.id, patch)}
              onRemove={() => remove(item.id)}
              onMove={(by) => move(index, by)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function ItemCard({
  item,
  index,
  count,
  onChange,
  onRemove,
  onMove,
}: {
  item: ExamItem;
  index: number;
  count: number;
  onChange: (patch: Partial<ExamItem>) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  const missing = item.readingIds.filter((id) => !readingById(id)?.available);
  return (
    <li className="flex gap-4 rounded-lg border border-line bg-panel p-4">
      <span
        aria-hidden
        className="sticky flex h-9 w-9 shrink-0 items-center justify-center text-h3 text-sticky-ink"
        style={
          {
            background: COLORS[index % COLORS.length],
            "--tilt": `${index % 2 ? 2 : -2}deg`,
          } as React.CSSProperties
        }
      >
        {index + 1}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <Input
          value={item.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Name this item (e.g. Plato's cave, or Locke vs. Hobbes on the state of nature)"
          aria-label={`Item ${index + 1} title`}
          className="font-medium"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {item.readingIds.map((id) => {
            const r = readingById(id);
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-md border border-line bg-paper px-2 py-0.5 text-small">
                {r ? readingLabel(r) : id}
                <button
                  type="button"
                  aria-label="Remove reading"
                  onClick={() =>
                    onChange({
                      readingIds: item.readingIds.filter((x) => x !== id),
                    })
                  }
                  className="text-ink-muted hover:text-ink"
                >
                  <X size={12} strokeWidth={1.5} />
                </button>
              </span>
            );
          })}
          {item.readingIds.length < 6 && (
            <Select
              value=""
              onChange={(e) => e.target.value && onChange({ readingIds: [...item.readingIds, e.target.value] })}
              className="h-7 w-auto text-small text-ink-muted"
              aria-label="Add a reading to this item"
            >
              <option value="">{item.readingIds.length ? "+ another reading" : "+ link a reading"}</option>
              {READINGS.filter((r) => !item.readingIds.includes(r.id)).map((r) => (
                <option key={r.id} value={r.id}>
                  {readingLabel(r)}
                </option>
              ))}
            </Select>
          )}
        </div>
        {missing.length > 0 && (
          <p className="text-small text-ink-muted">
            The examiner doesn&apos;t have the text of {missing.map((id) => readingById(id)?.author).join(", ")} (not in the course folder), so it will go on
            general knowledge for that.
          </p>
        )}
        <Textarea
          value={item.note}
          onChange={(e) => onChange({ note: e.target.value })}
          placeholder="Your angle (optional): what you want to talk about, a passage you love, a question it raised for you…"
          aria-label={`Item ${index + 1} notes`}
          className="min-h-16 text-small"
          maxLength={1200}
        />
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <IconButton label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp size={14} strokeWidth={1.5} />
        </IconButton>
        <IconButton label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown size={14} strokeWidth={1.5} />
        </IconButton>
        <IconButton label="Remove item" onClick={onRemove}>
          <Trash2 size={14} strokeWidth={1.5} />
        </IconButton>
      </div>
    </li>
  );
}

function IconButton({ label, children, ...props }: { label: string } & React.ComponentPropsWithoutRef<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="rounded-md p-1.5 text-ink-muted hover:bg-panel-hover hover:text-ink disabled:opacity-30"
      {...props}
    >
      {children}
    </button>
  );
}

/** The syllabus as a checklist: tick as many readings as you like (up to 8); each becomes an item. */
function ReadingPicker({
  used,
  count,
  full,
  onToggle,
  onOwn,
  onClose,
}: {
  used: Set<string>;
  count: number;
  full: boolean;
  onToggle: (readingId: string) => void;
  onOwn: () => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const days = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return readingsByDay()
      .map((d) => ({
        ...d,
        readings: d.readings.filter((r) => !needle || `${r.author} ${r.title} ${r.topic}`.toLowerCase().includes(needle)),
      }))
      .filter((d) => d.readings.length);
  }, [q]);

  return (
    <div className="rounded-lg border border-line bg-panel">
      <div className="[position:sticky] top-0 z-10 flex items-center gap-2 rounded-t-lg border-b border-line bg-panel p-3">
        <Search size={16} strokeWidth={1.5} className="text-ink-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a reading: author, title, or theme"
          className="h-8 flex-1 bg-transparent text-body outline-none placeholder:text-ink-faint"
          autoFocus
        />
        <span className={cn("shrink-0 text-small", full ? "font-medium text-ink" : "text-ink-muted")}>
          {count} of {ITEM_COUNT} picked
        </span>
        {!full && (
          <Button size="sm" onClick={onOwn}>
            Your own topic
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
      {full && <p className="border-b border-line px-4 py-2 text-small text-ink-muted">That&apos;s {ITEM_COUNT}. Untick one to swap it for another.</p>}
      <div className="p-2">
        {days.map((d) => (
          <div key={d.date} className="mb-2">
            <p className="px-2 pb-1 pt-2 text-label text-ink-muted">{classDayLabel(d.date)}</p>
            {d.readings.map((r) => {
              const checked = used.has(r.id);
              const disabled = !checked && full;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={disabled}
                  onClick={() => onToggle(r.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-panel-hover disabled:cursor-not-allowed disabled:opacity-40",
                    checked && "bg-panel-hover",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border",
                      checked ? "border-ink bg-ink text-paper" : "border-ink-faint",
                    )}
                  >
                    {checked && <Check size={12} strokeWidth={2.5} />}
                  </span>
                  <span className="text-body">
                    <span className="font-medium">{r.author}</span>, {r.title}
                  </span>
                  <span className="truncate text-small text-ink-muted">{r.topic}</span>
                  <span className="ml-auto shrink-0 text-small text-ink-faint">{r.available ? r.source : "text not in folder"}</span>
                </button>
              );
            })}
          </div>
        ))}
        {!days.length && <p className="p-4 text-small text-ink-muted">Nothing matches. Use &ldquo;Your own topic&rdquo; for something not on the list.</p>}
      </div>
    </div>
  );
}
