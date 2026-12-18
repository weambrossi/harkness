import { expect, test, vi } from "vitest";
import type { LiveAction } from "@/lib/session/types";

const handleAction = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/lib/server/session/live", () => ({ handleAction, LiveActionError: class extends Error {} }));
vi.mock("@/lib/server/session/store", () => ({ loadEvents: () => [] }));

import { POST } from "./route";

// Keyed by type, so adding a LiveAction without listing it here fails typecheck.
const ACTIONS: { [K in LiveAction["type"]]: Extract<LiveAction, { type: K }> } = {
  teach: { type: "teach", text: "Hi", input: "voice" },
  answer: { type: "answer", questionId: "q1", text: "Yes", input: "voice" },
  call_on: { type: "call_on", questionId: "q1", via: "voice" },
  expire: { type: "expire", questionId: "q1" },
  defer: { type: "defer", questionId: "q1" },
  concept: { type: "concept", index: 1 },
  tick: { type: "tick" },
  end: { type: "end" },
};

const post = (action: unknown) =>
  POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ action }) }), {
    params: Promise.resolve({ sessionId: "s1" }),
  });

test.each(Object.values(ACTIONS))("accepts $type", async (action) => {
  const res = await post(action);
  expect(res.status).toBe(200);
  expect(handleAction).toHaveBeenLastCalledWith("s1", action, 0);
});

test("rejects unknown actions", async () => {
  expect((await post({ type: "nope" })).status).toBe(400);
});
