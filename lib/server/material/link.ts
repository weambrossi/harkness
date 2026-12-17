import "server-only";
import { lookup } from "node:dns/promises";
import type { MaterialKind } from "@/db/schema";
import { MAX_UPLOAD_BYTES } from "@/lib/material/fileKinds";
import {
  filenameFor,
  htmlToText,
  isPrivateAddress,
  kindForContentType,
  LinkError,
  parseLink,
  rewriteKnownLink,
} from "@/lib/material/link";

const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;

/** Refuses hosts that resolve to this machine or a private network. */
async function assertPublicHost(url: URL) {
  const host = url.hostname;
  if (isPrivateAddress(host)) throw new LinkError("Links to this computer or a private network can't be imported.");
  const addresses = await lookup(host, { all: true }).catch(() => {
    throw new LinkError(`Couldn't find ${host}. Check the link for typos.`);
  });
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new LinkError("Links to this computer or a private network can't be imported.");
  }
}

async function readCapped(res: Response): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES) throw new LinkError("That file is larger than 25 MB.");
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_UPLOAD_BYTES) {
      await reader.cancel();
      throw new LinkError("That file is larger than 25 MB.");
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

/** Fetches a link, following redirects by hand so every hop is checked. */
async function fetchPublic(start: URL): Promise<{ res: Response; url: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; HarknessStudyApp/1.0)",
        accept: "text/html,application/xhtml+xml,application/pdf,text/plain,*/*;q=0.8",
      },
    }).catch((e: unknown) => {
      const timedOut = e instanceof Error && e.name === "TimeoutError";
      throw new LinkError(timedOut ? "The site took too long to respond." : "Couldn't reach that site.");
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new LinkError("That link redirects somewhere we can't follow.");
      continue;
    }
    return { res, url };
  }
  throw new LinkError("That link redirects too many times.");
}

export type FetchedMaterial = { filename: string; kind: MaterialKind; mimeType: string; bytes: Uint8Array };

/** Downloads a link and turns it into something the material pipeline can read. */
export async function fetchLinkMaterial(input: string): Promise<FetchedMaterial> {
  const original = parseLink(input);
  const isGoogle = original.hostname === "docs.google.com";
  const { res, url } = await fetchPublic(rewriteKnownLink(original));

  if (res.status === 401 || res.status === 403) {
    throw new LinkError(
      isGoogle
        ? "That Google file isn't public. Set sharing to “Anyone with the link”, or download it and upload the file."
        : "That page needs a sign-in. Download it and upload the file instead.",
    );
  }
  if (res.status === 404) throw new LinkError("Nothing found at that link (404).");
  if (!res.ok) throw new LinkError(`The site answered with an error (${res.status}).`);

  const contentType = res.headers.get("content-type") ?? "";
  const match = kindForContentType(contentType);
  // Google redirects private docs to a sign-in page.
  if (isGoogle && match?.ext === "html") {
    throw new LinkError("That Google file isn't public. Set sharing to “Anyone with the link”, or download it and upload the file.");
  }
  if (!match) {
    throw new LinkError("Harkness can't read that kind of link. Try a web page, a PDF, or a public Google Doc or Slides link.");
  }

  const bytes = await readCapped(res);
  if (!bytes.byteLength) throw new LinkError("That link came back empty.");

  if (match.ext === "html") {
    const { title, text } = htmlToText(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
    if (text.length < 200) {
      throw new LinkError("Couldn't find much readable text on that page. It may need JavaScript or a sign-in; try copying the text into notes instead.");
    }
    const body = `# ${title || original.hostname}\n\nSource: ${original.href}\n\n${text}\n`;
    return { filename: filenameFor(url, title, "md"), kind: "text", mimeType: "text/markdown", bytes: new TextEncoder().encode(body) };
  }

  const disposition = res.headers.get("content-disposition") ?? "";
  const named = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)?.[1];
  const title = named ? decodeURIComponent(named).replace(/\.[a-z0-9]+$/i, "") : "";
  return {
    filename: filenameFor(url, title, match.ext),
    kind: match.kind,
    mimeType: contentType.split(";")[0].trim(),
    bytes,
  };
}
