/**
 * Calling on a student by saying their name (SPEC §4; GLOSSARY "Call on").
 * Only students with a raised hand can match. To avoid false calls mid-lesson,
 * the name has to be near the start or end of a short utterance
 * ("Ben, go ahead", "yes, Cleo?", "go ahead Ana").
 */
const MAX_WORDS = 8;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/** Speech recognition often misspells names slightly ("Clio" for "Cleo"). */
function sameName(heard: string, name: string): boolean {
  if (heard === name) return true;
  if (name.length >= 4 && heard.length >= 3) return editDistance(heard, name) <= 1;
  return false;
}

export function matchCalledName(text: string, raised: { id: string; name: string }[]): string | null {
  const w = words(text);
  if (!w.length || w.length > MAX_WORDS) return null;
  // Positions allowed: first two words, or the last word.
  const positions = [0, 1, w.length - 1].filter((p, i, arr) => p >= 0 && p < w.length && arr.indexOf(p) === i);

  for (const p of positions) {
    const hits = raised.filter((s) => {
      const nameWords = words(s.name);
      if (!nameWords.length) return false;
      // Match first name (and optionally the full name).
      return sameName(w[p], nameWords[0]);
    });
    // Ambiguous (two raised students with near-identical names): prefer an exact match.
    if (hits.length === 1) return hits[0].id;
    if (hits.length > 1) {
      const exact = hits.filter((s) => words(s.name)[0] === w[p]);
      if (exact.length === 1) return exact[0].id;
      return null;
    }
  }
  return null;
}

/** "End the session" by voice (open question #10, interim: asks for a spoken yes). */
export function isEndCommand(text: string): boolean {
  const t = words(text).join(" ");
  return /^(ok(ay)? |alright |so )?(let'?s )?(end|finish|stop) (the |this )?(session|class)( now)?$/.test(t);
}

export function isYes(text: string): boolean {
  return /^(yes|yeah|yep|sure|confirm|end it|do it)\b/.test(words(text).join(" "));
}

export function isNo(text: string): boolean {
  return /^(no|nope|cancel|not yet|keep going)\b/.test(words(text).join(" "));
}

/** Guided mode: "next concept", "let's move on", "next topic" (SPEC §3 "Moving between concepts"). */
export function isNextConceptCommand(text: string): boolean {
  const t = words(text).join(" ");
  return /^(ok(ay)? |alright |so )?(let'?s )?(go to the |on to the )?(next (concept|topic|one)|move on)( please)?$/.test(t);
}

/** Park the called-on question: "let's come back to that" (SPEC §4 "Parking a question"). */
export function isDeferCommand(text: string): boolean {
  const t = words(text).join(" ");
  return /^(ok(ay)? |good question |great question )?(let'?s |we'?ll |i'?ll )?(come|get) back to (that|this|it)( later)?$/.test(t);
}
