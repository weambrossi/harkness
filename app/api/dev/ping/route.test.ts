import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

describe("GET /api/dev/ping", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns the model reply in development (mock model)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reply).toMatch(/mock/);
  });

  it("is hidden outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await GET();
    expect(res.status).toBe(404);
  });
});
