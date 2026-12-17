/** Where a chunk of extracted text came from inside its file. */
export type Locator = {
  page?: number;
  slide?: number;
  lineStart?: number;
  lineEnd?: number;
};

export function locatorLabel(locator: Locator): string {
  if (locator.slide != null) return `Slide ${locator.slide}`;
  if (locator.page != null) return `Page ${locator.page}`;
  if (locator.lineStart != null) {
    return locator.lineEnd != null && locator.lineEnd !== locator.lineStart
      ? `Lines ${locator.lineStart}–${locator.lineEnd}`
      : `Line ${locator.lineStart}`;
  }
  return "Text";
}

export function shortLocator(locator: Locator): string {
  if (locator.slide != null) return `slide ${locator.slide}`;
  if (locator.page != null) return `p. ${locator.page}`;
  if (locator.lineStart != null) return `line ${locator.lineStart}`;
  return "";
}
