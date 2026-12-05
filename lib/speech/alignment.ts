/**
 * Joins per-chunk character alignments from a streamed TTS response into one
 * timeline. If a chunk's times restart near zero, they're relative to that
 * chunk, so we offset them by where the previous chunk ended.
 */
export type ChunkAlignment = { characters: string[]; startTimes: number[]; endTimes: number[] };

export function appendAlignment(
  acc: { startTimes: number[]; lastEnd: number },
  chunk: ChunkAlignment | null,
): { startTimes: number[]; lastEnd: number } {
  if (!chunk || !chunk.startTimes.length) return acc;
  const first = chunk.startTimes[0];
  const offset = acc.startTimes.length && first < acc.lastEnd - 0.05 ? acc.lastEnd : 0;
  const startTimes = [...acc.startTimes, ...chunk.startTimes.map((t) => t + offset)];
  const lastEnd = Math.max(acc.lastEnd, (chunk.endTimes.at(-1) ?? chunk.startTimes.at(-1)!) + offset);
  return { startTimes, lastEnd };
}
