import { describe, expect, it } from "vitest";
import { filenameFor, htmlToText, isPrivateAddress, kindForContentType, LinkError, parseLink, rewriteKnownLink } from "./link";

describe("parseLink", () => {
  it("adds https when the scheme is missing", () => {
    expect(parseLink("en.wikipedia.org/wiki/Cell").href).toBe("https://en.wikipedia.org/wiki/Cell");
  });
  it("rejects empty input, other schemes and credentials", () => {
    expect(() => parseLink("  ")).toThrow(LinkError);
    expect(() => parseLink("ftp://example.com/a.pdf")).toThrow(LinkError);
    expect(() => parseLink("file:///etc/passwd")).toThrow(LinkError);
    expect(() => parseLink("https://user:pw@example.com")).toThrow(LinkError);
    expect(() => parseLink("not a link at all")).toThrow(LinkError);
    expect(() => parseLink("notalink")).toThrow(LinkError);
    expect(() => parseLink("https://exa mple.com")).toThrow(LinkError);
  });
});

describe("isPrivateAddress", () => {
  it.each(["localhost", "app.localhost", "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.5", "169.254.169.254", "::1", "[::1]", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"])(
    "blocks %s",
    (a) => expect(isPrivateAddress(a)).toBe(true),
  );
  it.each(["example.com", "8.8.8.8", "172.32.0.1", "2606:4700::1111"])("allows %s", (a) => expect(isPrivateAddress(a)).toBe(false));
});

describe("rewriteKnownLink", () => {
  it("turns Google Docs and Slides share links into exports", () => {
    expect(rewriteKnownLink(new URL("https://docs.google.com/document/d/abc123/edit?usp=sharing")).href).toBe(
      "https://docs.google.com/document/d/abc123/export?format=docx",
    );
    expect(rewriteKnownLink(new URL("https://docs.google.com/presentation/d/xyz/edit#slide=id.p")).href).toBe(
      "https://docs.google.com/presentation/d/xyz/export?format=pptx",
    );
  });
  it("leaves other links alone", () => {
    const u = new URL("https://example.com/notes");
    expect(rewriteKnownLink(u)).toBe(u);
  });
});

describe("kindForContentType", () => {
  it("maps common types", () => {
    expect(kindForContentType("application/pdf")).toEqual({ kind: "pdf", ext: "pdf" });
    expect(kindForContentType("text/html; charset=utf-8")).toEqual({ kind: "text", ext: "html" });
    expect(kindForContentType("application/zip")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("keeps the title, headings and paragraphs and drops scripts and menus", () => {
    const { title, text } = htmlToText(`<html><head><title>Cells &amp; Organelles</title><script>var x=1</script></head>
      <body><nav>Home | About</nav><article><h1>Cells</h1><p>A cell is the <b>basic</b> unit of life.</p>
      <ul><li>Nucleus</li><li>Mitochondria</li></ul></article><footer>© 2026</footer></body></html>`);
    expect(title).toBe("Cells & Organelles");
    expect(text).toContain("# Cells");
    expect(text).toContain("A cell is the basic unit of life.");
    expect(text).toContain("- Nucleus");
    expect(text).not.toContain("var x");
    expect(text).not.toContain("About");
    expect(text).not.toContain("2026");
  });
});

describe("filenameFor", () => {
  it("uses the title, falling back to the path or host", () => {
    expect(filenameFor(new URL("https://a.com/x"), "Intro: Cells/Tissues", "md")).toBe("Intro Cells Tissues.md");
    expect(filenameFor(new URL("https://a.com/files/lecture-3.pdf"), "", "pdf")).toBe("lecture-3.pdf");
    expect(filenameFor(new URL("https://a.com/"), "", "md")).toBe("a.com.md");
  });
});
