/**
 * Shared request, document, and field limits. Keeping these in one module
 * prevents the analyze output and ask/draft validators from drifting apart.
 */

export const MAX_FILES = 4;
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Total upload bytes across all files. Stays under the Vercel 4.5 MB request cap. */
export const MAX_TOTAL_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Hard cap for the multipart request itself (4 MB of files plus small form overhead). */
export const MAX_MULTIPART_REQUEST_BYTES = 4_600_000;

export const MAX_PAGES_PER_DOC = 30;
export const MAX_TEXT_CHARS = 80_000;
export const MAX_PAGE_CHARS = 80_000;
export const MAX_TOTAL_CHARS = 160_000;

export const MIN_QUESTION_COUNT = 7;
export const MAX_QUESTION_COUNT = 10;
export const MIN_QUESTION_CHARS = 10;
export const MIN_SUMMARY_CHARS = 30;
export const MIN_QUOTE_ALNUM = 8;
export const MAX_DOC_STRING_CHARS = 160;

export const FIELD_TEXT_MAX: Record<string, number> = {
  company: 160,
  candidateName: 120,
  title: 160,
  planName: 160,
};

export const FIELD_NUMBER_BOUNDS: Record<string, { min: number; max: number }> = {
  baseSalary: { min: 0, max: 1e9 },
  targetBonusPercent: { min: 0, max: 1000 },
  signOnBonus: { min: 0, max: 1e9 },
  signOnRepaymentMonths: { min: 0, max: 120 },
  optionCount: { min: 0, max: 1e10 },
  strikePrice: { min: 0, max: 1e7 },
  vestingYears: { min: 0, max: 50 },
  cliffMonths: { min: 0, max: 600 },
  postTerminationExerciseDays: { min: 0, max: 3650 },
  optionExpirationYears: { min: 0, max: 100 },
  fullyDilutedShares: { min: 0, max: 1e12 },
};

export const MAX_ANSWER_CHARS = 2400;
export const MAX_HISTORY_MESSAGE_CHARS = 2400;
export const MAX_QUESTION_CHARS = 600;
export const MAX_ASKS = 16;
export const MAX_RAW_CITATIONS = 12;
export const MAX_DISPLAY_CITATIONS = 3;
export const MAX_EMAIL_BODY_CHARS = 4000;
