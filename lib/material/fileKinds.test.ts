import { describe, expect, it } from "vitest";
import { kindFor } from "./fileKinds";

describe("kindFor", () => {
  it.each([
    ["notes.pdf", "pdf"],
    ["Lecture.PDF", "pdf"],
    ["essay.docx", "docx"],
    ["deck.pptx", "pptx"],
    ["readme.md", "text"],
    ["notes.txt", "text"],
    ["schema.sql", "code"],
    ["main.py", "code"],
    ["App.tsx", "code"],
    ["photo.JPG", "image"],
  ])("%s → %s", (name, kind) => {
    expect(kindFor(name)).toBe(kind);
  });

  it.each(["setup.exe", "archive.zip", "noextension", "old.doc", "old.ppt"])("rejects %s", (name) => {
    expect(kindFor(name)).toBeNull();
  });
});
