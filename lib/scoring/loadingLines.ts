/** What the report page says while a class is being graded. */
export type LoadingLine = { text: string; /** The student this line is about. */ studentId?: string };

type Student = { id: string; name: string };

/** How long each line stays up. */
export const LINE_MS = 2_600;

const ABOUT_ASKERS = [(n: string) => `Checking ${n}'s confusion rate`, (n: string) => `Re-reading what you told ${n}`, (n: string) => `Asking ${n} if that made sense`];
const ABOUT_LISTENERS = [(n: string) => `Borrowing ${n}'s notes`, (n: string) => `Seeing what stuck with ${n}`];

/**
 * The lines, in order. Students who were called on get lines about their
 * questions; `askers` holds their ids.
 */
export function loadingLines(students: Student[], askers: string[]): LoadingLine[] {
  const asked = students.filter((s) => askers.includes(s.id)).slice(0, 3);
  const listened = students.filter((s) => !askers.includes(s.id)).slice(0, 2);
  return [
    { text: "Loading your responses" },
    { text: "Playing back the lesson" },
    ...asked.map((s, i) => ({ text: ABOUT_ASKERS[i](s.name), studentId: s.id })),
    { text: "Checking your facts against the material" },
    ...listened.map((s, i) => ({ text: ABOUT_LISTENERS[i](s.name), studentId: s.id })),
    { text: "Looking for anything you skipped" },
    { text: "Adding up your score" },
  ];
}

/** Which line to show after `elapsedMs`. Once they've all been seen, it loops past the two opening lines. */
export function lineAt(elapsedMs: number, count: number): number {
  const i = Math.floor(Math.max(0, elapsedMs) / LINE_MS);
  return i < count ? i : 2 + ((i - count) % (count - 2));
}
