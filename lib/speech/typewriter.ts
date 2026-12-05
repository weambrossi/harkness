/**
 * How many characters of a line should be visible at `elapsedMs`
 * (DESIGN: the question "types out in sync with their ElevenLabs voice").
 * With alignment (character start times from the TTS stream) it follows the
 * voice; otherwise it types at a steady reading pace.
 */
export const DEFAULT_CHARS_PER_SECOND = 32;

export function visibleChars(
  text: string,
  elapsedMs: number,
  opts: { startTimes?: number[]; charsPerSecond?: number } = {},
): number {
  if (elapsedMs <= 0) return 0;
  const { startTimes } = opts;
  if (startTimes && startTimes.length) {
    const t = elapsedMs / 1000;
    // Count characters whose start time has passed (start times are ascending).
    let lo = 0;
    let hi = startTimes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (startTimes[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    // Alignment may cover a normalised version of the text; scale to the shown text.
    return Math.min(text.length, Math.round((lo / startTimes.length) * text.length));
  }
  const cps = opts.charsPerSecond ?? DEFAULT_CHARS_PER_SECOND;
  return Math.min(text.length, Math.floor((elapsedMs / 1000) * cps));
}
