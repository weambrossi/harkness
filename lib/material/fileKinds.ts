import type { MaterialKind } from "@/db/schema";

/** Max upload size (open question #23 sets the real limit; this is the interim). */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const TEXT_EXTS = ["txt", "md", "markdown", "rst", "csv", "tsv", "json", "yaml", "yml", "xml", "html", "htm", "tex"];

const CODE_EXTS = [
  "js", "jsx", "ts", "tsx", "mjs", "cjs", "py", "rb", "java", "kt", "kts", "scala", "go", "rs", "c", "h",
  "cpp", "cc", "hpp", "cs", "swift", "m", "php", "sql", "sh", "bash", "zsh", "r", "jl", "lua", "dart",
  "hs", "ex", "exs", "erl", "clj", "ml", "fs", "vue", "svelte", "css", "scss", "toml", "ini", "ipynb",
];

const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp", "gif"];

export const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

/** Maps a filename to a material kind, or null if Harkness can't read it. */
export function kindFor(filename: string): MaterialKind | null {
  const ext = extensionOf(filename);
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  if (TEXT_EXTS.includes(ext)) return "text";
  if (CODE_EXTS.includes(ext)) return "code";
  if (IMAGE_EXTS.includes(ext)) return "image";
  return null;
}

export const ACCEPT_ATTRIBUTE = [
  ".pdf",
  ".docx",
  ".pptx",
  ...TEXT_EXTS.map((e) => `.${e}`),
  ...CODE_EXTS.map((e) => `.${e}`),
  ...IMAGE_EXTS.map((e) => `.${e}`),
].join(",");

export const SUPPORTED_SUMMARY = "PDF, Word (.docx), PowerPoint (.pptx), text/Markdown, code files, and images of notes";
