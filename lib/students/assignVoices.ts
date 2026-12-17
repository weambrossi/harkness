/**
 * Gives every student in a session a voice. A student's chosen voice wins;
 * the rest get distinct voices from the library, picked by a seed (the
 * session ID) so a student sounds the same for the whole session.
 */
export function assignVoices(
  students: { id: string; voiceId: string | null }[],
  library: string[],
  seed: string,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const taken = new Set(students.map((s) => s.voiceId).filter((v): v is string => Boolean(v)));
  const free = library.filter((v) => !taken.has(v));
  const pool = free.length ? free : library;
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  let next = 0;
  for (const s of students) {
    if (s.voiceId) out[s.id] = s.voiceId;
    else out[s.id] = pool.length ? pool[(h + next++) % pool.length] : null;
  }
  return out;
}
