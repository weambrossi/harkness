/**
 * Turns a stream of speech-recognition results into utterances that end at a
 * pause (SPEC §4: "After each pause in the teacher's speech … the class reviews
 * what was just said"). Pure and clock-driven, so it's tested with synthetic
 * timelines; the browser hook feeds it real events.
 */
export type SegmenterOptions = { pauseMs: number; maxSegmentMs: number };

export type Segmenter = {
  /** A recognition result: finalized text (if any) and the current interim text. */
  onResult(r: { finalText?: string; interimText: string; at: number }): void;
  /** Call regularly; returns a finished utterance when the pause has been long enough. */
  tick(now: number): string | null;
  /** What's been heard so far in the current utterance (for captions). */
  current(): string;
  /** Drop everything (e.g. while a student speaks). */
  reset(): void;
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export function createSegmenter(opts: SegmenterOptions): Segmenter {
  let finals: string[] = [];
  let interim = "";
  let lastActivity = 0;
  let startedAt = 0;

  const text = () => clean([...finals, interim].join(" "));

  return {
    onResult({ finalText, interimText, at }) {
      if (!text() && (finalText?.trim() || interimText.trim())) startedAt = at;
      if (finalText?.trim()) finals.push(finalText.trim());
      interim = interimText;
      if (finalText?.trim() || interimText.trim()) lastActivity = at;
    },
    tick(now) {
      const t = text();
      if (!t) return null;
      const paused = now - lastActivity >= opts.pauseMs;
      // A long monologue flushes at a sentence boundary we already have (finals only).
      const tooLong = now - startedAt >= opts.maxSegmentMs && finals.length > 0;
      if (!paused && !tooLong) return null;
      const out = paused ? t : clean(finals.join(" "));
      finals = [];
      if (paused) interim = "";
      startedAt = paused ? 0 : now;
      return out || null;
    },
    current: text,
    reset() {
      finals = [];
      interim = "";
      startedAt = 0;
      lastActivity = 0;
    },
  };
}
