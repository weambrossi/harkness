import { describe, expect, it } from "vitest";
import { assignVoices } from "./assignVoices";

describe("assignVoices", () => {
  const library = ["v1", "v2", "v3", "v4"];

  it("keeps a chosen voice and fills the rest with distinct library voices", () => {
    const out = assignVoices(
      [
        { id: "a", voiceId: "v2" },
        { id: "b", voiceId: null },
        { id: "c", voiceId: null },
      ],
      library,
      "session-1",
    );
    expect(out.a).toBe("v2");
    expect(out.b).not.toBe("v2");
    expect(out.c).not.toBe("v2");
    expect(out.b).not.toBe(out.c);
  });

  it("is stable for the same seed", () => {
    const students = [{ id: "a", voiceId: null }, { id: "b", voiceId: null }];
    expect(assignVoices(students, library, "s")).toEqual(assignVoices(students, library, "s"));
  });

  it("leaves students silent when the library is empty", () => {
    expect(assignVoices([{ id: "a", voiceId: null }], [], "s")).toEqual({ a: null });
  });
});
