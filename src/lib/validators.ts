import { z } from "zod";
import {
  MAX_ANSWER_CHARS,
  MAX_ASKS,
  MAX_DOC_STRING_CHARS,
  MAX_FILES,
  MAX_HISTORY_MESSAGE_CHARS,
  MAX_PAGE_CHARS,
  MAX_PAGES_PER_DOC,
  MAX_QUESTION_CHARS,
  MAX_RAW_CITATIONS,
  MAX_TOTAL_CHARS,
} from "./limits";

const trimmedText = (min: number, max: number) => z.string().trim().min(min).max(max);

const nullableShortText = (max: number) =>
  z
    .string()
    .max(max * 2)
    .nullish()
    .transform((value) => {
      if (typeof value !== "string") return null;
      const trimmed = value.replace(/\s+/g, " ").trim();
      if (trimmed.length === 0) return null;
      return trimmed.slice(0, max);
    });

const boundedNumber = (min: number, max: number) => z.number().min(min).max(max).nullable();

export const draftAskSchema = z.object({
  id: trimmedText(1, 64),
  title: trimmedText(1, 160),
  ask: trimmedText(5, 420),
});

export const draftFactsSchema = z
  .object({
    baseSalary: boundedNumber(0, 1e9),
    optionCount: boundedNumber(0, 1e10),
    strikePrice: boundedNumber(0, 1e7),
    targetBonusPercent: boundedNumber(0, 1000),
  })
  .partial()
  .nullish();

export const draftRequestSchema = z.object({
  candidateName: nullableShortText(120),
  company: nullableShortText(160),
  roleTitle: nullableShortText(160),
  tone: z.enum(["friendly", "direct"]),
  asks: z.array(draftAskSchema).min(1).max(MAX_ASKS),
  facts: draftFactsSchema,
});

export type DraftRequestInput = z.infer<typeof draftRequestSchema>;

const accelerationEnum = z
  .enum(["none", "discretionary", "single_trigger", "double_trigger", "other"])
  .nullable();
const frequencyEnum = z.enum(["monthly", "quarterly", "annual", "other"]).nullable();
const equityTypeEnum = z.enum(["options", "rsu", "restricted_stock", "other"]).nullable();

export const dealContextSchema = z.object({
  company: nullableShortText(160),
  candidateName: nullableShortText(120),
  title: nullableShortText(160),
  startDate: nullableShortText(32),
  offerDate: nullableShortText(32),
  grantDate: nullableShortText(32),
  vestingCommencementDate: nullableShortText(32),
  equityType: equityTypeEnum,
  optionCount: boundedNumber(0, 1e10),
  strikePrice: boundedNumber(0, 1e7),
  cliffMonths: boundedNumber(0, 600),
  vestingYears: boundedNumber(0, 50),
  vestingFrequency: frequencyEnum,
  postTerminationExerciseDays: boundedNumber(0, 3650),
  earlyExerciseAllowed: z.boolean().nullable(),
  acceleration: accelerationEnum,
  optionExpirationYears: boundedNumber(0, 100),
  baseSalary: boundedNumber(0, 1e9),
  targetBonusPercent: boundedNumber(0, 1000),
  bonusGuaranteed: z.boolean().nullable(),
  signOnBonus: boundedNumber(0, 1e9),
  signOnRepaymentMonths: boundedNumber(0, 120),
  fullyDilutedShares: boundedNumber(0, 1e12),
});

export const askDocumentSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(MAX_DOC_STRING_CHARS),
  pages: z.array(z.string().max(MAX_PAGE_CHARS)).min(1).max(MAX_PAGES_PER_DOC),
});

export const askHistorySchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: trimmedText(1, MAX_HISTORY_MESSAGE_CHARS),
});

export const askRequestSchema = z.object({
  question: trimmedText(3, MAX_QUESTION_CHARS),
  history: z.array(askHistorySchema).max(8).default([]),
  dealContext: dealContextSchema,
  documents: z.array(askDocumentSchema).min(1).max(MAX_FILES),
  analysisToken: trimmedText(20, 2048),
}).refine(
  (request) =>
    request.documents.reduce(
      (total, doc) => total + doc.pages.reduce((sum, page) => sum + page.length, 0),
      0,
    ) <= MAX_TOTAL_CHARS,
  { message: "Document text is too long for follow-up questions." },
);

export type AskRequestInput = z.infer<typeof askRequestSchema>;

export const askModelAnswerSchema = z.object({
  answer: z.string().min(2).max(MAX_ANSWER_CHARS * 4),
  citations: z
    .array(
      z.object({
        documentId: z.string().min(1).max(40),
        quote: z.string().min(1).max(1200),
      }),
    )
    .max(MAX_RAW_CITATIONS),
  notCovered: z.boolean(),
});

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request.";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}
