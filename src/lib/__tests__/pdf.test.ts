import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildTextDocument,
  cleanPageText,
  DocumentError,
  extractPdfDocument,
  loadSampleDocuments,
  MAX_FILE_BYTES,
  splitTextIntoPages,
} from "../pdf";

describe("cleanPageText", () => {
  it("normalizes line endings, collapses runs of spaces, and trims blank lines", () => {
    expect(cleanPageText("Hello   world\r\n\r\n\r\n  next line \n")).toBe("Hello world\n\nnext line");
    expect(cleanPageText("a\u0000b")).toBe("ab");
  });
});

describe("buildTextDocument", () => {
  it("rejects text that is too short to verify anything", () => {
    let error: unknown;
    try {
      buildTextDocument("Pasted offer text", "too short");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(DocumentError);
    expect((error as DocumentError).code).toBe("TEXT_TOO_SHORT");
  });

  it("builds a single-page document from ordinary text", () => {
    const text = "You will receive an annual base salary of $185,000. Your employment is at-will and either party may terminate it.";
    const doc = buildTextDocument("", text);
    expect(doc.id).toBe("pasted");
    expect(doc.name).toBe("Pasted offer text");
    expect(doc.pageCount).toBe(1);
    expect(doc.charCount).toBe(text.length);
    expect(doc.pages[0]).toBe(text);
  });

  it("splits explicit form-feed pages and long text at paragraph boundaries", () => {
    const explicit = splitTextIntoPages("Page one text\fPage two text\f\fPage four text");
    expect(explicit).toEqual(["Page one text", "Page two text", "Page four text"]);

    const paragraphs = Array.from({ length: 12 }, (_, index) => `Paragraph ${index + 1}. ${"word ".repeat(150).trim()}.`).join("\n\n");
    const pages = splitTextIntoPages(paragraphs, 3200);
    expect(pages.length).toBeGreaterThan(2);
    for (const page of pages) {
      expect(page.length).toBeGreaterThan(100);
      expect(page.length).toBeLessThanOrEqual(3200);
    }
    expect(pages.join("\n")).toContain("Paragraph 1.");
    expect(pages.join("\n")).toContain("Paragraph 12.");
  });

  it("hard-splits a single paragraph that exceeds the page target", () => {
    const pages = splitTextIntoPages("x".repeat(7000), 3200);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toHaveLength(3200);
  });
});

describe("extractPdfDocument", () => {
  it("reads the real sample offer letter and keeps page numbers aligned", async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(process.cwd(), "public", "samples", "offer-letter.pdf")));
    const doc = await extractPdfDocument("offer-letter", "offer-letter.pdf", bytes);
    expect(doc.pageCount).toBe(2);
    expect(doc.pages[0]).toContain("annual base salary of $185,000");
    expect(doc.pages[0]).toContain("Senior Software Engineer");
    expect(doc.pages[0]).toContain("Your employment is at-will");
    expect(doc.pages[1]).toContain("This offer is contingent upon");
    expect(doc.charCount).toBe(doc.pages.reduce((sum, page) => sum + page.length, 0));
  });

  it("rejects files that are not valid PDFs", async () => {
    await expect(extractPdfDocument("bad", "bad.pdf", new Uint8Array([1, 2, 3, 4]))).rejects.toMatchObject({ code: "INVALID_PDF" });
  });

  it("rejects empty files and oversized files", async () => {
    await expect(extractPdfDocument("empty", "empty.pdf", new Uint8Array())).rejects.toMatchObject({ code: "EMPTY_FILE" });
    const oversized = new Uint8Array(MAX_FILE_BYTES + 1);
    await expect(extractPdfDocument("big", "big.pdf", oversized)).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
  });

  it("loads both bundled sample PDFs", async () => {
    const docs = await loadSampleDocuments();
    expect(docs.map((doc) => doc.name)).toEqual(["offer-letter.pdf", "option-grant.pdf"]);
    expect(docs.map((doc) => doc.pageCount)).toEqual([2, 2]);
    expect(docs[1].pages[1]).toContain("Acceleration is not automatic");
  });
});
