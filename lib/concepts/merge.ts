/**
 * Pure merge of AI concept proposals into the Teacher's existing list
 * (SPEC §1: "merged … without wiping the teacher's edits"; TASKS T2.3).
 *
 * Rules:
 * - Never changes existing rows (titles, order, summaries), edited or not.
 * - Never revives a concept or subtopic the Teacher deleted (tombstones match too).
 * - Dedupes by normalised title against existing rows (live and deleted) and
 *   within the proposals themselves.
 * - New concepts are appended after the current last position.
 * - New subtopics on an existing live concept are appended to it.
 * - Only chunk IDs in `validChunkIds` are kept as sources.
 */

export type ExistingConcept = {
  id: string;
  title: string;
  position: number;
  deleted: boolean;
  subtopics: { id: string; title: string; position: number; deleted: boolean }[];
};

export type ProposedConcept = {
  title: string;
  summary: string;
  sourceChunkIds: string[];
  subtopics: { title: string; summary: string; sourceChunkIds: string[] }[];
};

export type MergeProposal = {
  newConcepts: ProposedConcept[];
  newSubtopics: { conceptId: string; title: string; summary: string; sourceChunkIds: string[] }[];
  extraSources: { conceptId: string; subtopicTitle?: string; chunkIds: string[] }[];
};

export type MergePlan = {
  concepts: {
    title: string;
    summary: string;
    position: number;
    sourceChunkIds: string[];
    subtopics: { title: string; summary: string; position: number; sourceChunkIds: string[] }[];
  }[];
  subtopics: { conceptId: string; title: string; summary: string; position: number; sourceChunkIds: string[] }[];
  sources: { conceptId: string; subtopicId?: string; chunkIds: string[] }[];
};

/** Lowercase, strip punctuation/articles, collapse spaces, naive singular. */
export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");
}

export function planMerge(existing: ExistingConcept[], proposal: MergeProposal, validChunkIds: Set<string>): MergePlan {
  const keep = (ids: string[]) => [...new Set(ids.filter((id) => validChunkIds.has(id)))];

  const takenConceptTitles = new Set(existing.map((c) => normaliseTitle(c.title)));
  const byId = new Map(existing.map((c) => [c.id, c]));
  let nextPosition = existing.reduce((max, c) => Math.max(max, c.position), -1) + 1;

  const plan: MergePlan = { concepts: [], subtopics: [], sources: [] };

  for (const pc of proposal.newConcepts) {
    const key = normaliseTitle(pc.title);
    if (!key || takenConceptTitles.has(key)) continue;
    takenConceptTitles.add(key);

    const seenSubs = new Set<string>();
    const subs = pc.subtopics
      .filter((s) => {
        const k = normaliseTitle(s.title);
        if (!k || seenSubs.has(k)) return false;
        seenSubs.add(k);
        return true;
      })
      .map((s, i) => ({ title: s.title.trim(), summary: s.summary.trim(), position: i, sourceChunkIds: keep(s.sourceChunkIds) }));

    plan.concepts.push({
      title: pc.title.trim(),
      summary: pc.summary.trim(),
      position: nextPosition++,
      sourceChunkIds: keep(pc.sourceChunkIds),
      subtopics: subs,
    });
  }

  const addedSubs = new Map<string, Set<string>>();
  for (const ps of proposal.newSubtopics) {
    const concept = byId.get(ps.conceptId);
    if (!concept || concept.deleted) continue;
    const key = normaliseTitle(ps.title);
    if (!key) continue;
    const taken = addedSubs.get(concept.id) ?? new Set(concept.subtopics.map((s) => normaliseTitle(s.title)));
    addedSubs.set(concept.id, taken);
    if (taken.has(key)) continue;
    taken.add(key);
    const position = concept.subtopics.reduce((m, s) => Math.max(m, s.position), -1) + 1 + plan.subtopics.filter((s) => s.conceptId === concept.id).length;
    plan.subtopics.push({
      conceptId: concept.id,
      title: ps.title.trim(),
      summary: ps.summary.trim(),
      position,
      sourceChunkIds: keep(ps.sourceChunkIds),
    });
  }

  for (const es of proposal.extraSources) {
    const concept = byId.get(es.conceptId);
    if (!concept || concept.deleted) continue;
    const chunkIds = keep(es.chunkIds);
    if (!chunkIds.length) continue;
    let subtopicId: string | undefined;
    if (es.subtopicTitle) {
      const sub = concept.subtopics.find((s) => !s.deleted && normaliseTitle(s.title) === normaliseTitle(es.subtopicTitle!));
      if (!sub) continue;
      subtopicId = sub.id;
    }
    plan.sources.push({ conceptId: concept.id, subtopicId, chunkIds });
  }

  return plan;
}

/** First-run extraction is a merge into an empty list. */
export function planFirstRun(proposed: ProposedConcept[], validChunkIds: Set<string>): MergePlan {
  return planMerge([], { newConcepts: proposed, newSubtopics: [], extraSources: [] }, validChunkIds);
}
