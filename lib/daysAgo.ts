const DAY = 86_400_000;
const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

/** "today", "yesterday", "5 days ago", then a date after two weeks. Counts calendar days, not 24-hour spans. */
export function daysAgo(date: Date, now: Date = new Date()): string {
  const days = Math.max(0, Math.round((midnight(now) - midnight(date)) / DAY));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `on ${date.toLocaleDateString(undefined, { month: "short", day: "numeric", year })}`;
}
