import { describe, expect, it } from "vitest";
import { takeJsonObject } from "./elevenlabs";

describe("takeJsonObject", () => {
  it("takes newline-delimited objects one by one", () => {
    const buf = '{"a":1}\n{"b":"x}y"}\n';
    const first = takeJsonObject(buf)!;
    expect(JSON.parse(first.json)).toEqual({ a: 1 });
    const second = takeJsonObject(first.rest)!;
    expect(JSON.parse(second.json)).toEqual({ b: "x}y" });
    expect(takeJsonObject(second.rest)).toBeNull();
  });

  it("waits for an incomplete object", () => {
    expect(takeJsonObject('{"audio_base64":"abc')).toBeNull();
  });

  it("handles nested objects and escaped quotes", () => {
    const r = takeJsonObject('{"alignment":{"characters":["\\"","}"]}}{"next":1}')!;
    expect(JSON.parse(r.json).alignment.characters).toEqual(['"', "}"]);
    expect(r.rest).toBe('{"next":1}');
  });
});
