import data from "@/course/syllabus.json";

/**
 * FYSM 168's reading list and final-exam brief (course/syllabus.json).
 * Titles and dates only: the texts themselves live in the built corpus
 * (scripts/course/build_corpus.py), which is never committed.
 */
export type Reading = {
  id: string;
  date: string;
  author: string;
  title: string;
  topic: string;
  /** Where students read it (e.g. "Sourcebook item 3", "GT 67–85"). */
  source: string;
  /** False when the text isn't in the course folder (Great Tradition pages etc.). */
  available: boolean;
};

export const COURSE = data.course;
export const EXAM = data.course.exam;
export const ITEM_COUNT = EXAM.itemCount;

export const READINGS: Reading[] = data.readings.map((r) => ({
  id: r.id,
  date: r.date,
  author: r.author,
  title: r.title,
  topic: r.topic,
  source: r.source,
  available: r.sources.length > 0,
}));

const byId = new Map(READINGS.map((r) => [r.id, r]));

export function readingById(id: string): Reading | undefined {
  return byId.get(id);
}

export function readingLabel(r: Reading): string {
  return `${r.author}, ${r.title}`;
}

/** "Mon, Sept. 14" style class-day label. */
export function classDayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Readings grouped by class day, in syllabus order. */
export function readingsByDay(): { date: string; readings: Reading[] }[] {
  const out: { date: string; readings: Reading[] }[] = [];
  for (const r of READINGS) {
    const last = out[out.length - 1];
    if (last?.date === r.date) last.readings.push(r);
    else out.push({ date: r.date, readings: [r] });
  }
  return out;
}

/**
 * Names the speech-to-text should expect, so "Glaucon" isn't heard as
 * "glow con". ElevenLabs allows up to 100 terms and 1,000 characters.
 */
export const SPEECH_KEYTERMS: string[] = (() => {
  const extra = [
    "Socrates", "Glaucon", "Thrasymachus", "Meno", "Crito", "Leviathan", "Quixote", "Sancho Panza", "Beatrice", "Virgil",
    "Odysseus", "Aeneas", "Laura", "Faust", "Mephistopheles", "Satan", "eudaimonia", "virtù", "fortuna", "Glorious Revolution",
    "state of nature", "social contract", "invisible hand", "Kissel",
  ];
  const authors = READINGS.flatMap((r) => r.author.split(/,| & | et al\./).map((a) => a.trim())).filter((a) => a && !/^(Various|Bible|Framers)$/.test(a));
  const terms = [...new Set([...extra, ...authors])].slice(0, 100);
  const out: string[] = [];
  let chars = 0;
  for (const t of terms) {
    if (chars + t.length > 1_000) break;
    out.push(t);
    chars += t.length;
  }
  return out;
})();
