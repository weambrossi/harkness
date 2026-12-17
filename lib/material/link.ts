/**
 * Pure helpers for importing material from a link (no network here, so they're testable).
 * The fetch itself lives in lib/server/material/link.ts.
 */
import type { MaterialKind } from "@/db/schema";

export class LinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LinkError";
  }
}

/** Parses what the user typed; adds https:// when the scheme is missing. */
export function parseLink(input: string): URL {
  const raw = input.trim();
  if (!raw) throw new LinkError("Paste a link first.");
  if (/\s/.test(raw)) throw new LinkError("That doesn't look like a link. Try copying it from the address bar.");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new LinkError("That doesn't look like a link. Try copying it from the address bar.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new LinkError("Only http and https links can be imported.");
  }
  if (url.username || url.password) throw new LinkError("Links with a username or password can't be imported.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const looksLikeHost = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || host.includes(":") || host === "localhost";
  if (!looksLikeHost) throw new LinkError("That doesn't look like a link. Try copying it from the address bar.");
  return url;
}

/** True for addresses on this machine or a private network, which we never fetch. */
export function isPrivateAddress(address: string): boolean {
  const a = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (a === "localhost" || a.endsWith(".localhost") || a.endsWith(".local") || a.endsWith(".internal")) return true;
  const v4 = a.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [p, q] = [Number(v4[1]), Number(v4[2])];
    return (
      p === 0 ||
      p === 10 ||
      p === 127 ||
      (p === 100 && q >= 64 && q <= 127) ||
      (p === 169 && q === 254) ||
      (p === 172 && q >= 16 && q <= 31) ||
      (p === 192 && q === 168) ||
      p >= 224
    );
  }
  if (a.includes(":")) {
    if (a === "::" || a === "::1") return true;
    if (a.startsWith("::ffff:")) return isPrivateAddress(a.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(a);
  }
  return false;
}

/**
 * Google Docs / Slides / Sheets share links → their export URLs, so a public
 * doc comes back as a file instead of the editor page.
 */
export function rewriteKnownLink(url: URL): URL {
  if (url.hostname !== "docs.google.com") return url;
  const m = url.pathname.match(/^\/(document|presentation|spreadsheets)\/d\/([^/]+)/);
  if (!m) return url;
  const [, type, id] = m;
  const format = type === "document" ? "docx" : type === "presentation" ? "pptx" : "csv";
  return new URL(`https://docs.google.com/${type}/d/${id}/export?format=${format}`);
}

const MIME_KINDS: [RegExp, MaterialKind, string][] = [
  [/^application\/pdf/, "pdf", "pdf"],
  [/^application\/vnd\.openxmlformats-officedocument\.wordprocessingml/, "docx", "docx"],
  [/^application\/vnd\.openxmlformats-officedocument\.presentationml/, "pptx", "pptx"],
  [/^image\/png/, "image", "png"],
  [/^image\/jpe?g/, "image", "jpg"],
  [/^image\/webp/, "image", "webp"],
  [/^image\/gif/, "image", "gif"],
  [/^text\/csv/, "text", "csv"],
  [/^text\/markdown/, "text", "md"],
  [/^text\/plain/, "text", "txt"],
  [/^text\/html|^application\/xhtml/, "text", "html"],
];

/** Material kind and extension for a response's content type, or null if unsupported. */
export function kindForContentType(contentType: string): { kind: MaterialKind; ext: string } | null {
  const ct = contentType.toLowerCase();
  for (const [re, kind, ext] of MIME_KINDS) if (re.test(ct)) return { kind, ext };
  return null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Readable text from an HTML page: title, headings and paragraphs, without scripts, menus or footers. */
export function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : "";

  // Prefer the main article when the page marks one.
  const main = html.match(/<(article|main)\b[\s\S]*?<\/\1>/i)?.[0] ?? html;

  const text = main
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h([1-6])[^>]*>/gi, (_m, n: string) => `\n\n${"#".repeat(Number(n))} `)
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|h[1-6]|li|tr|blockquote|pre|table|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");

  const cleaned = decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/[ \t\f\v ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text: cleaned };
}

/** A tidy filename for imported material. */
export function filenameFor(url: URL, title: string, ext: string): string {
  const fromPath = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "").replace(/\.[a-z0-9]+$/i, "");
  const base = (title || fromPath || url.hostname)
    .replace(/[\\/:*?"<>|\n\r\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "Imported page"}.${ext}`;
}
