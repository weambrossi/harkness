import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "@/lib/server/db";

export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

/** Saves bytes under data/uploads/<folder>/<name>; returns the path relative to data/. */
export async function saveUpload(folder: string, name: string, bytes: Uint8Array): Promise<string> {
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "");
  const dir = path.join(UPLOADS_DIR, safeFolder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, safeName), bytes);
  return path.join("uploads", safeFolder, safeName);
}

function resolveInsideData(relative: string): string {
  const full = path.resolve(DATA_DIR, relative);
  if (!full.startsWith(path.resolve(DATA_DIR) + path.sep)) throw new Error("Path escapes data directory");
  return full;
}

export async function readUpload(relative: string): Promise<Buffer> {
  return fs.readFile(resolveInsideData(relative));
}

export async function deleteUpload(relative: string): Promise<void> {
  await fs.rm(resolveInsideData(relative), { force: true });
}

export async function deleteUploadFolder(folder: string): Promise<void> {
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeFolder) return;
  await fs.rm(path.join(UPLOADS_DIR, safeFolder), { recursive: true, force: true });
}
