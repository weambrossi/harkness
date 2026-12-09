/**
 * The student cookie: "<learnerId>.<hmac>". Signed with SESSION_SECRET so a
 * student can't swap in someone else's id. Web Crypto only, so it runs in the
 * proxy and in route handlers alike.
 */
export const COOKIE_NAME = "fysm_student";
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 120; // the rest of the semester and then some

const encoder = new TextEncoder();

function secret(): string {
  const s = process.env.SESSION_SECRET?.trim();
  if (s) return s;
  if (process.env.CLASS_PASSCODE?.trim()) throw new Error("SESSION_SECRET must be set when CLASS_PASSCODE is set");
  return "local-dev-only-secret";
}

async function hmac(value: string, key = secret()): Promise<string> {
  const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(value)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signLearnerId(id: string, key?: string): Promise<string> {
  return `${id}.${await hmac(id, key)}`;
}

/** The learner id if the token is genuine, else null. */
export async function verifyLearnerToken(token: string | undefined, key?: string): Promise<string | null> {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = token.slice(0, dot);
  const expected = await hmac(id, key);
  const given = token.slice(dot + 1);
  if (expected.length !== given.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0 ? id : null;
}

/** Constant-time-ish passcode check (case and surrounding spaces ignored). */
export function passcodeMatches(given: string, expected: string): boolean {
  const a = given.trim().toLowerCase();
  const b = expected.trim().toLowerCase();
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
