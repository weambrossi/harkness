import "server-only";

/**
 * Runs async jobs one at a time per key (e.g. per classroom), so concept
 * extraction and merging never race each other. In-process only, which is
 * fine for a local single-user app.
 *
 * Kept on globalThis because Next gives pages and API routes separate copies of
 * this module. With one queue each, ending a class and opening its report would
 * both score it at the same time.
 */
const shared = globalThis as typeof globalThis & { harknessQueue?: Map<string, Promise<unknown>> };
const chains = (shared.harknessQueue ??= new Map());

export function serialize<T>(key: string, job: () => Promise<T>): Promise<T> {
  const previous = chains.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(job);
  chains.set(key, next);
  next.finally(() => {
    if (chains.get(key) === next) chains.delete(key);
  }).catch(() => undefined);
  return next;
}

export function isQueued(key: string): boolean {
  return chains.has(key);
}

/** Fire-and-forget with error logging (background work after a request returns). */
export function background(label: string, job: () => Promise<unknown>) {
  job().catch((error) => console.error(`[background:${label}]`, error));
}
