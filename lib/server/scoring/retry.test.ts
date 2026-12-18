import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/lib/server/db";
import { createClassroom } from "@/lib/server/classrooms";
import { addConcept } from "@/lib/server/concepts/queries";
import { seatDefaultClass } from "@/lib/server/students";
import { sessions } from "@/db/schema";
import { AiJobError } from "@/lib/server/ai/run";
import { createSession } from "@/lib/server/session/create";
import { appendEvents, getSession } from "@/lib/server/session/store";
import { scoreSession } from "./score";

const failures = vi.hoisted(() => ({ queue: [] as string[], calls: 0 }));

vi.mock("@/lib/server/ai/run", async (original) => {
  const real = await original<typeof import("@/lib/server/ai/run")>();
  return {
    ...real,
    runJob: (opts: Parameters<typeof real.runJob>[0]) => {
      if (opts.job !== "scoreSession") return real.runJob(opts);
      failures.calls++;
      const kind = failures.queue.shift() as AiJobError["kind"] | undefined;
      return kind ? Promise.reject(new real.AiJobError("scoreSession", kind, kind)) : real.runJob(opts);
    },
  };
});

async function endedSession() {
  const db = createDb(":memory:");
  const c = createClassroom({ name: "Databases", color: "blue" }, db);
  const keys = addConcept(c.id, "Primary keys", db);
  seatDefaultClass(c.id, db);
  const s = await createSession(c.id, { mode: "guided", timerMinutes: 5, conceptIds: [keys.id] }, db);
  appendEvents(s.id, [{ type: "session_ended", payload: {} }], db);
  db.update(sessions).set({ status: "ended" }).run();
  return { db, id: s.id };
}

beforeEach(() => {
  failures.queue = [];
  failures.calls = 0;
});

describe("scoring retries", () => {
  it("gets through a couple of failures without telling the Teacher", async () => {
    const { db, id } = await endedSession();
    failures.queue = ["credits", "provider"];
    await scoreSession(id, db, [0, 0, 0]);
    expect(failures.calls).toBe(3);
    expect(getSession(id, db)).toMatchObject({ status: "scored", scoringError: null });
  });

  it("says why when it runs out of tries", async () => {
    const { db, id } = await endedSession();
    failures.queue = ["credits", "credits"];
    await scoreSession(id, db, [0]);
    const s = getSession(id, db);
    expect(s?.status).toBe("scoring_failed");
    expect(s?.scoringError).toMatch(/balance is too low/);
  });
});
