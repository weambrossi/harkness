import { nextConceptIndex } from "@/lib/classrooms/road";
import type { ConceptProgress } from "@/lib/scoring/strength";

/** What the home page suggests teaching (docs/DESIGN.md "Home"). Pure, so the choices are easy to test. */

const SHOWN = 2;

export type HomeConcept = {
  id: string;
  title: string;
  rating: ConceptProgress["rating"];
  score: number | null;
  /** Start of the latest scored session that taught it. */
  lastTaughtAt: Date | null;
};

export type HomeClassroom = {
  id: string;
  name: string;
  color: string;
  concepts: HomeConcept[];
  studentCount: number;
  materialCount: number;
  /** Material is still being read into concepts. */
  reading: boolean;
  /** Start of the latest session, whatever became of it. */
  lastSessionAt: Date | null;
  live: LiveSession | null;
};

export type LiveSession = {
  id: string;
  startedAt: Date;
  /** The concept being taught now. Null in Open mode. */
  concept: { id: string; title: string } | null;
  /** Everything picked for this session. Empty in Open mode. */
  conceptIds: string[];
};

type Position = { number: number; total: number };
type SetupNeed = "material" | "reading" | "concepts" | "students";

export type UpNext =
  | { kind: "live"; classroom: HomeClassroom; session: LiveSession; position: Position | null }
  | { kind: "teach"; classroom: HomeClassroom; concept: HomeConcept; position: Position }
  | { kind: "setup"; classroom: HomeClassroom; need: SetupNeed };

export type ReviewRow = { classroom: HomeClassroom; concept: HomeConcept; status: "Weak" | "Review" };
/** `isNext` is false for a concept further along the same classroom's road. */
export type OtherRow = { classroom: HomeClassroom; concept: HomeConcept; isNext: boolean };

export type HomePlan = { upNext: UpNext | null; review: ReviewRow[]; others: OtherRow[] };

/** A session needs both something to teach and someone to teach it to. */
const teachable = (c: HomeClassroom) => c.concepts.length > 0 && c.studentCount > 0;

const nextConcept = (concepts: HomeConcept[]): HomeConcept | undefined => concepts[nextConceptIndex(concepts)];

function positionOf(classroom: HomeClassroom, conceptId: string | undefined): Position | null {
  const i = classroom.concepts.findIndex((c) => c.id === conceptId);
  return i < 0 ? null : { number: i + 1, total: classroom.concepts.length };
}

/** Newest activity first. Classrooms never taught keep their order, at the end. */
function byRecency(classrooms: HomeClassroom[]) {
  return [...classrooms].sort((a, b) => (b.lastSessionAt?.getTime() ?? 0) - (a.lastSessionAt?.getTime() ?? 0));
}

function setupNeed(c: HomeClassroom): SetupNeed {
  if (c.concepts.length) return "students";
  if (c.reading) return "reading";
  return c.materialCount ? "concepts" : "material";
}

function chooseUpNext(classrooms: HomeClassroom[], ready: HomeClassroom[]): UpNext | null {
  const live = classrooms
    .flatMap((classroom) => (classroom.live ? [{ classroom, session: classroom.live }] : []))
    .sort((a, b) => b.session.startedAt.getTime() - a.session.startedAt.getTime())[0];
  if (live) return { kind: "live", ...live, position: positionOf(live.classroom, live.session.concept?.id) };

  const classroom = ready[0];
  if (classroom) {
    const concept = nextConcept(classroom.concepts)!;
    return { kind: "teach", classroom, concept, position: positionOf(classroom, concept.id)! };
  }

  // Nothing can be taught yet: point at the classroom closest to ready.
  const unfinished = classrooms.find((c) => c.concepts.length) ?? classrooms.find((c) => c.reading) ?? classrooms[0];
  return unfinished ? { kind: "setup", classroom: unfinished, need: setupNeed(unfinished) } : null;
}

/** Weak concepts first, then okay ones; lowest score first within each. */
function chooseReview(ready: HomeClassroom[], used: Set<string>): ReviewRow[] {
  const rated = (rating: "weak" | "okay") =>
    ready
      .flatMap((classroom) => classroom.concepts.map((concept) => ({ classroom, concept })))
      .filter(({ concept }) => concept.rating === rating && !used.has(concept.id))
      .sort((a, b) => (a.concept.score ?? 0) - (b.concept.score ?? 0))
      .map((row): ReviewRow => ({ ...row, status: rating === "weak" ? "Weak" : "Review" }));
  return [...rated("weak"), ...rated("okay")].slice(0, SHOWN);
}

/** The next concept of each other classroom, then whatever untaught concepts follow. */
function chooseOthers(ready: HomeClassroom[], upNextClassroomId: string | undefined, used: Set<string>): OtherRow[] {
  const elsewhere = ready.filter((c) => c.id !== upNextClassroomId);
  const rows: OtherRow[] = [];
  const taken = new Set(used);
  const take = (classroom: HomeClassroom, concept: HomeConcept) => {
    if (taken.has(concept.id) || rows.length >= SHOWN) return;
    taken.add(concept.id);
    rows.push({ classroom, concept, isNext: concept.id === nextConcept(classroom.concepts)?.id });
  };

  for (const classroom of elsewhere) take(classroom, nextConcept(classroom.concepts)!);

  const here = ready.filter((c) => c.id === upNextClassroomId);
  for (const classroom of [...here, ...elsewhere]) {
    while (rows.length < SHOWN) {
      const following = nextConcept(classroom.concepts.filter((c) => !taken.has(c.id)));
      if (following?.rating !== "untaught") break;
      take(classroom, following);
    }
  }
  return rows;
}

/** Picks one thing to teach next, then short lists of concepts to review or teach instead. No concept appears twice. */
export function planHome(classrooms: HomeClassroom[]): HomePlan {
  const ready = byRecency(classrooms.filter(teachable));
  const upNext = chooseUpNext(classrooms, ready);

  const used = new Set<string>();
  if (upNext?.kind === "teach") used.add(upNext.concept.id);
  if (upNext?.kind === "live") upNext.session.conceptIds.forEach((id) => used.add(id));

  const review = chooseReview(ready, used);
  review.forEach((r) => used.add(r.concept.id));
  return { upNext, review, others: chooseOthers(ready, upNext?.classroom.id, used) };
}
