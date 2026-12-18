import { z } from "zod";

const MAX_DOC_TOTAL_CHARS = 140_000;

const nullableShortText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((value) => {
      if (typeof value !== "string") return null;
      const trimmed = value.replace(/\s+/g, " ").trim();
      return trimmed.length > 0 ? trimmed : null;
    });

const boundedNumber = (min: number, max: number) => z.number().min(min).max(max).nullable();

export const draftAskSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  ask: z.string().min(5).max(420),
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
  asks: z.array(draftAskSchema).min(1).max(8),
  facts: draftFactsSchema,
});

export type DraftRequestInput = z.infer<typeof draftRequestSchema>;

const accelerationEnum = z
  .enum(["none", "discretionary", "single_trigger", "double_trigger", "other"])
  .nullable();
const frequencyEnum = z.enum(["monthly", "quarterly", "annual", "other"]).nullable();

export const dealContextSchema = z.object({
  company: nullableShortText(160),
  candidateName: nullableShortText(120),
  title: nullableShortText(160),
  startDate: nullableShortText(32),
  grantDate: nullableShortText(32),
  vestingCommencementDate: nullableShortText(32),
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
  name: z.string().min(1).max(160),
  pages: z.array(z.string().max(30_000)).min(1).max(30),
});

export const askHistorySchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

export const askRequestSchema = z.object({
  question: z.string().min(3).max(600),
  history: z.array(askHistorySchema).max(8).default([]),
  dealContext: dealContextSchema,
  documents: z
    .array(askDocumentSchema)
    .min(1)
    .max(4)
    .refine(
      (docs) => docs.reduce((total, doc) => total + doc.pages.reduce((sum, page) => sum + page.length, 0), 0) <= MAX_DOC_TOTAL_CHARS,
      { message: "Document text is too long for follow-up questions." },
    ),
});

export type AskRequestInput = z.infer<typeof askRequestSchema>;

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request.";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}
