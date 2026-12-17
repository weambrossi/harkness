/**
 * Whisper invents stock phrases when a clip is mostly silence or noise
 * ("Thank you.", "Thanks for watching!"). A whole utterance that is only one
 * of these, or only punctuation, is dropped instead of sent as teaching.
 */
const PHANTOMS = new Set([
  "thank you",
  "thank you very much",
  "thanks",
  "thanks for watching",
  "thank you for watching",
  "thanks for listening",
  "please subscribe",
  "subscribe",
  "bye",
  "you",
  "so",
  "uh",
  "um",
  "hmm",
  "okay",
]);

export function cleanTranscript(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  const bare = t.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, "").trim();
  if (!bare || PHANTOMS.has(bare)) return "";
  return t;
}
