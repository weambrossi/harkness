import "server-only";
import type { ProgressLine } from "@/lib/material/notes";

/**
 * What the agent is doing to each file right now. In memory only: work restarts
 * after a server restart, and so does its log. Survives dev hot reloads.
 */
const store = globalThis as unknown as { harknessProgress?: Map<string, ProgressLine[]> };
const logs: Map<string, ProgressLine[]> = (store.harknessProgress ??= new Map());

export function startProgress(materialId: string) {
  logs.set(materialId, []);
}

/** Adds a line, or updates the line with the same key in place. */
export function logProgress(materialId: string, line: ProgressLine) {
  const lines = logs.get(materialId);
  if (!lines) return;
  const i = lines.findIndex((l) => l.key === line.key);
  if (i === -1) lines.push(line);
  else lines[i] = line;
}

export function endProgress(materialId: string) {
  logs.delete(materialId);
}

/** The log so far, or null when nothing is running for this file. */
export function progressOf(materialId: string): ProgressLine[] | null {
  return logs.get(materialId) ?? null;
}
