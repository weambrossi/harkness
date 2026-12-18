import { expect, test } from "vitest";
import { matchDraft } from "./drafts";

const said = "The heap grows up from the bottom and the stack grows down from the top of memory.";

test("a draft of the whole thing leaves nothing over, whatever the punctuation", () => {
  expect(matchDraft("the heap grows up from the bottom, and the stack grows down from the top of memory", said)).toMatchObject({ tail: "", coverage: 1 });
});

test("a draft of most of it hands back what came after", () => {
  expect(matchDraft("The heap grows up from the bottom and the stack", said)?.tail).toBe("grows down from the top of memory.");
});

test("a draft of too little, or of something else, isn't used", () => {
  expect(matchDraft("The heap grows", said)).toBeNull();
  expect(matchDraft("Primary keys must be unique so every row can be found again quickly", said)).toBeNull();
  expect(matchDraft("", said)).toBeNull();
});
