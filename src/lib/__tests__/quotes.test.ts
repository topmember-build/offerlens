import { describe, expect, it } from "vitest";
import { verifyCitations } from "../ask";
import { cleanQuote, findPatternQuote, normalizeForMatch, verifyQuote, type QuoteDocument } from "../quotes";

const docs: QuoteDocument[] = [
  {
    id: "doc-1",
    name: "offer-letter.pdf",
    pages: [
      "On behalf of Kestrel Works, Inc. (the “Company”), we are delighted to offer you the position of Senior Software Engineer.\nYou will receive an annual base salary of $185,000, payable in accordance with the Company’s standard payroll schedule and subject to applicable withholdings.",
      "The exercise price will be $4.25 per share. Your employment is at-will. Either you or the Company may terminate your employment at any time, with or without cause or notice.",
    ],
  },
  {
    id: "doc-2",
    name: "option-grant.pdf",
    pages: [
      "The Option may not be exercised before it vests. Unless the Administrator determines otherwise, you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates for any reason other than death or disability.",
      "In the event of a Corporate Transaction, the Administrator may, in its sole discretion, cause all or a portion of the unvested Option to vest and become exercisable. Acceleration is not automatic and requires action by the Administrator.",
    ],
  },
];

describe("verifyQuote", () => {
  it("finds a verbatim quote and reports the document and page", () => {
    const result = verifyQuote("annual base salary of $185,000, payable in accordance with the Company's standard payroll schedule", docs);
    expect(result.status).toBe("verified");
    if (result.status !== "verified") return;
    expect(result.documentId).toBe("doc-1");
    expect(result.documentName).toBe("offer-letter.pdf");
    expect(result.page).toBe(1);
    expect(result.pageEnd).toBe(1);
  });

  it("tolerates line wraps, curly quotes, and case differences", () => {
    const result = verifyQuote("YOU WILL RECEIVE AN ANNUAL BASE SALARY OF $185,000,   payable in\naccordance with the company’s standard payroll schedule", docs);
    expect(result.status).toBe("verified");
  });

  it("strips wrapping quotation marks the model may add", () => {
    expect(cleanQuote('"The Option may not be exercised before it vests."')).toBe("The Option may not be exercised before it vests.");
    const result = verifyQuote('"The Option may not be exercised before it vests."', docs);
    expect(result.status).toBe("verified");
    if (result.status === "verified") expect(result.documentId).toBe("doc-2");
  });

  it("reports the right page and spans page breaks", () => {
    const pageTwo = verifyQuote("the exercise price will be $4.25 per share. Your employment is at-will.", [
      { id: "a", name: "a.pdf", pages: ["Some earlier page text.", "the exercise price will be $4.25 per share. Your employment is at-will."] },
    ]);
    expect(pageTwo.status).toBe("verified");
    if (pageTwo.status === "verified") {
      expect(pageTwo.page).toBe(2);
      expect(pageTwo.pageEnd).toBe(2);
    }

    const cross = verifyQuote("subject to applicable withholdings. The exercise price will be $4.25 per share.", docs);
    expect(cross.status).toBe("verified");
    if (cross.status === "verified") {
      expect(cross.documentId).toBe("doc-1");
      expect(cross.page).toBe(1);
      expect(cross.pageEnd).toBe(2);
    }

    // A one-word fragment on either side of a page break is not enough.
    const oneWord = verifyQuote("withholdings. The exercise price will be $4.25 per share.", docs);
    expect(oneWord.status).toBe("unverified");
  });

  it("rejects planted fabricated quotes, even when only a number changes", () => {
    const planted = verifyQuote("annual base salary of $195,000, payable in accordance with the Company's standard payroll schedule", docs);
    expect(planted.status).toBe("unverified");

    const alteredNumber = verifyQuote("The exercise price will be $5.25 per share.", docs);
    expect(alteredNumber.status).toBe("unverified");

    const paraphrased = verifyQuote("You may exercise your vested options for 90 days after you leave the company.", docs);
    expect(paraphrased.status).toBe("unverified");
  });

  it("rejects quotes with ellipses, quotes that are too short, and empty quotes", () => {
    expect(verifyQuote("annual base salary of $185,000 ... standard payroll schedule", docs).status).toBe("unverified");
    expect(verifyQuote("annual base salary of $185,000 … standard payroll schedule", docs).status).toBe("unverified");
    expect(verifyQuote("the", docs).status).toBe("unverified");
    expect(verifyQuote("   ", docs).status).toBe("unverified");
    expect(verifyQuote("$185,000 and more text that is not there", docs).status).toBe("unverified");
  });

  it("matches the real sample PDF text after normalization", () => {
    // Bracket text in the PDF was extracted with letter spacing in the header,
    // but body sentences remain contiguous.
    const sample = docs[1];
    expect(verifyQuote("you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates", [sample]).status).toBe("verified");
  });
});

describe("normalizeForMatch", () => {
  it("keeps every letter and digit so fabricated wording cannot match", () => {
    expect(normalizeForMatch("  $185,000  ")).toBe("$185,000");
    expect(normalizeForMatch("Company’s")).toBe("company's");
    expect(normalizeForMatch("$185,000")).not.toBe(normalizeForMatch("$185,001"));
  });
});

describe("findPatternQuote", () => {
  it("returns a quote re-verified by the same verifier used for model quotes", () => {
    const match = findPatternQuote(docs, [/you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates[^.]*\./i]);
    expect(match).not.toBeNull();
    if (!match) return;
    expect(match.source.documentId).toBe("doc-2");
    expect(match.source.page).toBe(1);
    expect(match.quote).toContain("90 days");
    expect(verifyQuote(match.quote, docs).status).toBe("verified");
  });

  it("returns null when the pattern is not present", () => {
    expect(findPatternQuote(docs, [/double-trigger acceleration/i])).toBeNull();
  });
});

describe("verifyCitations", () => {
  it("keeps verified citations from the named document and drops everything else", () => {
    const result = verifyCitations(
      [
        { documentId: "doc-2", quote: "you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates" },
        // Real text, wrong document id -> dropped.
        { documentId: "doc-1", quote: "you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates" },
        // Fabricated quote -> dropped.
        { documentId: "doc-1", quote: "You will receive an annual base salary of $250,000." },
        // Unknown document -> dropped.
        { documentId: "doc-9", quote: "The Option may not be exercised before it vests." },
      ],
      docs,
    );
    expect(result.citations).toHaveLength(1);
    expect(result.dropped).toBe(3);
    expect(result.citations[0]).toEqual({
      quote: "you may exercise the vested portion of the Option only during your Service and for 90 days after your Service terminates",
      documentId: "doc-2",
      documentName: "option-grant.pdf",
      page: 1,
    });
  });

  it("caps verified citations at three and de-duplicates repeats", () => {
    const repeated = verifyCitations(
      [
        { documentId: "doc-1", quote: "Your employment is at-will." },
        { documentId: "doc-1", quote: "Your employment is at-will." },
        { documentId: "doc-1", quote: "The exercise price will be $4.25 per share." },
        { documentId: "doc-2", quote: "The Option may not be exercised before it vests." },
        { documentId: "doc-2", quote: "Acceleration is not automatic and requires action by the Administrator." },
      ],
      docs,
    );
    expect(repeated.citations).toHaveLength(3);
    expect(repeated.dropped).toBe(0);
    expect(repeated.omitted).toBe(2);
  });
});
