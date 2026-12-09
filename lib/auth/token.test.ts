import { describe, expect, it } from "vitest";
import { passcodeMatches, signLearnerId, verifyLearnerToken } from "./token";

describe("student token", () => {
  it("round-trips a learner id", async () => {
    const token = await signLearnerId("abc123", "k1");
    expect(await verifyLearnerToken(token, "k1")).toBe("abc123");
  });

  it("rejects a tampered id or a different key", async () => {
    const token = await signLearnerId("abc123", "k1");
    const [, sig] = token.split(".");
    expect(await verifyLearnerToken(`other.${sig}`, "k1")).toBeNull();
    expect(await verifyLearnerToken(token, "k2")).toBeNull();
    expect(await verifyLearnerToken(undefined, "k1")).toBeNull();
    expect(await verifyLearnerToken("garbage", "k1")).toBeNull();
  });
});

describe("passcodeMatches", () => {
  it("ignores case and spaces", () => {
    expect(passcodeMatches("  Meno168 ", "meno168")).toBe(true);
    expect(passcodeMatches("meno16", "meno168")).toBe(false);
  });
});
