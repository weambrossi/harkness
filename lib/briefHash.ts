/**
 * Fingerprint of everything a student brief depends on. When it changes, the
 * brief is stale and regenerated (TASKS T3.7; triggers per open question #18:
 * student settings, the concept list, and the set of material).
 * Seat order and voice are deliberately excluded: they don't change what a
 * student knows.
 */
export type BriefInputs = {
  student: { name: string; persona: string; personaNotes: string; knowledgeLevel: number };
  concepts: { id: string; title: string; subtopics: string[] }[];
  materialIds: string[];
};

function fnv1a(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function briefHash(inputs: BriefInputs): string {
  const canonical = JSON.stringify({
    s: [inputs.student.name, inputs.student.persona, inputs.student.personaNotes, inputs.student.knowledgeLevel],
    c: inputs.concepts.map((c) => [c.id, c.title, c.subtopics]),
    m: [...inputs.materialIds].sort(),
  });
  return fnv1a(canonical, 0x811c9dc5) + fnv1a(canonical, 0x01000193);
}
