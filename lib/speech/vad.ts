/**
 * Voice activity detection from microphone loudness. Pure and clock-driven:
 * the browser hook feeds it one RMS level every few tens of milliseconds and
 * acts on what it returns.
 *
 * - "start":   the Teacher started talking.
 * - "end":     they paused long enough; the utterance is ready to transcribe.
 * - "discard": the sound was too short to be speech (a cough, a click).
 * - "cut":     a long monologue hit the max length; send it and keep going.
 *
 * The noise floor adapts while nobody is talking, so a fan or a noisy room
 * raises the bar instead of reading as endless speech.
 */
export type VadEvent = "start" | "end" | "discard" | "cut";

export type VadOptions = {
  pauseMs: number;
  maxSegmentMs: number;
  /** Less voiced time than this in an utterance is noise. */
  minSpeechMs?: number;
  /** Absolute minimum RMS that counts as voice (0..1). */
  minLevel?: number;
  /** Voice must be this many times louder than the noise floor. */
  floorRatio?: number;
};

export type Vad = {
  feed(level: number, at: number): VadEvent | null;
  speaking(): boolean;
  /** How long the Teacher has been silent mid-utterance; 0 while there is voice or nobody is talking. */
  quietFor(at: number): number;
  reset(): void;
};

export function createVad(opts: VadOptions): Vad {
  const minSpeechMs = opts.minSpeechMs ?? 250;
  const minLevel = opts.minLevel ?? 0.012;
  const floorRatio = opts.floorRatio ?? 2.5;
  let floor: number | null = null;
  let speaking = false;
  let segmentStart = 0;
  let lastVoiced = 0;
  let voicedMs = 0;
  let lastAt: number | null = null;

  return {
    feed(level, at) {
      const dt = lastAt == null ? 0 : Math.min(at - lastAt, 250);
      lastAt = at;
      floor ??= level;
      const voiced = level > Math.max(minLevel, floor * floorRatio);
      if (!voiced && !speaking) floor = floor * 0.95 + level * 0.05;

      if (!speaking) {
        if (!voiced) return null;
        speaking = true;
        segmentStart = at;
        lastVoiced = at;
        voicedMs = 0;
        return "start";
      }

      if (voiced) {
        lastVoiced = at;
        voicedMs += dt;
      }
      if (at - lastVoiced >= opts.pauseMs) {
        speaking = false;
        return voicedMs >= minSpeechMs ? "end" : "discard";
      }
      if (at - segmentStart >= opts.maxSegmentMs) {
        segmentStart = at;
        voicedMs = 0;
        return "cut";
      }
      return null;
    },
    speaking: () => speaking,
    quietFor: (at) => (speaking ? at - lastVoiced : 0),
    reset() {
      speaking = false;
      voicedMs = 0;
      lastAt = null;
    },
  };
}
