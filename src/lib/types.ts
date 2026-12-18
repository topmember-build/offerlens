export type Severity = "high" | "medium" | "low" | "info";

export type FieldStatus = "verified" | "not_stated" | "unverified";

export type EquityType = "options" | "rsu" | "restricted_stock" | "other";
export type VestingFrequency = "monthly" | "quarterly" | "annual" | "other";
export type Acceleration =
  | "none"
  | "discretionary"
  | "single_trigger"
  | "double_trigger"
  | "other";

export interface SourceRef {
  documentId: string;
  documentName: string;
  page: number;
  pageEnd?: number;
}

export interface VerifiedField<T> {
  value: T | null;
  status: FieldStatus;
  quote: string | null;
  source: SourceRef | null;
}

export interface OfferFacts {
  company: VerifiedField<string>;
  candidateName: VerifiedField<string>;
  title: VerifiedField<string>;
  startDate: VerifiedField<string>;
  offerDate: VerifiedField<string>;
  baseSalary: VerifiedField<number>;
  targetBonusPercent: VerifiedField<number>;
  bonusGuaranteed: VerifiedField<boolean>;
  signOnBonus: VerifiedField<number>;
  signOnRepaymentMonths: VerifiedField<number>;
  equityType: VerifiedField<EquityType>;
  optionCount: VerifiedField<number>;
  strikePrice: VerifiedField<number>;
  grantDate: VerifiedField<string>;
  vestingCommencementDate: VerifiedField<string>;
  vestingYears: VerifiedField<number>;
  cliffMonths: VerifiedField<number>;
  vestingFrequency: VerifiedField<VestingFrequency>;
  postTerminationExerciseDays: VerifiedField<number>;
  earlyExerciseAllowed: VerifiedField<boolean>;
  acceleration: VerifiedField<Acceleration>;
  optionExpirationYears: VerifiedField<number>;
  planName: VerifiedField<string>;
  fullyDilutedShares: VerifiedField<number>;
}

export type FactKey = keyof OfferFacts;

export type IssueCode =
  | "malformed_field"
  | "quote_missing"
  | "quote_unverified"
  | "value_invalid"
  | "value_unsupported";

export interface ExtractionIssue {
  field: string;
  code: IssueCode;
  message: string;
  quote?: string | null;
}

export interface ParsedDocument {
  id: string;
  name: string;
  pages: string[];
  pageCount: number;
  charCount: number;
}

export interface RuleHint {
  ruleId: string;
  title: string;
  severity: Severity;
  quote: string;
  source: SourceRef;
  fallbackMeaning: string;
  fallbackAsk: string;
}

export interface Flag {
  id: string;
  ruleId: string;
  title: string;
  severity: Severity;
  quote: string;
  source: SourceRef;
  whatItMeans: string;
  ask: string;
  origin: "rule" | "model";
}

export interface ReceiptCall {
  id: string;
  stage: string;
  requestedModel: "auto";
  servedModel: string;
  latencyMs: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  totalTokens: number;
  reasoningTokens: number;
  actualCostUsd: number | null;
  baselineCostUsd: number;
  savedUsd: number | null;
  costSource: "provider" | "list-price" | "unknown";
  timestamp: string;
}

export interface ReceiptTotals {
  callCount: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  totalTokens: number;
  actualCostUsd: number;
  baselineCostUsd: number;
  /** Opus 5.5 baseline over calls that have an actual cost. */
  pricedBaselineUsd: number;
  pricedCalls: number;
  savedUsd: number;
  savingsPct: number | null;
  unpricedCalls: number;
}

export interface Receipt {
  calls: ReceiptCall[];
  totals: ReceiptTotals;
}

export interface SampleAssumptions {
  fullyDilutedShares?: number;
  note: string;
}

export interface AnalysisResult {
  live: boolean;
  analyzedAt: string;
  elapsedMs: number;
  documents: ParsedDocument[];
  facts: OfferFacts;
  issues: ExtractionIssue[];
  quotesChecked: number;
  quotesVerified: number;
  quotesDropped: number;
  flags: Flag[];
  questions: string[];
  summary: string;
  notices: string[];
  degraded: {
    analysis?: boolean;
  };
  receipt: Receipt;
  /** HMAC binding the verified context and documents to this server analysis. */
  analysisToken: string;
  sampleAssumptions?: SampleAssumptions;
}

export interface DraftAskInput {
  id: string;
  title: string;
  ask: string;
}

export interface DraftRequest {
  candidateName?: string | null;
  company?: string | null;
  roleTitle?: string | null;
  tone: "friendly" | "direct";
  asks: DraftAskInput[];
  facts?: {
    baseSalary: number | null;
    optionCount: number | null;
    strikePrice: number | null;
    targetBonusPercent: number | null;
  };
}

export interface DraftResult {
  subject: string;
  body: string;
  includedAskIds: string[];
  receipt: Receipt;
}

export interface DealContext {
  company: string | null;
  candidateName: string | null;
  title: string | null;
  startDate: string | null;
  offerDate: string | null;
  grantDate: string | null;
  vestingCommencementDate: string | null;
  equityType: EquityType | null;
  optionCount: number | null;
  strikePrice: number | null;
  cliffMonths: number | null;
  vestingYears: number | null;
  vestingFrequency: VestingFrequency | null;
  postTerminationExerciseDays: number | null;
  earlyExerciseAllowed: boolean | null;
  acceleration: Acceleration | null;
  optionExpirationYears: number | null;
  baseSalary: number | null;
  targetBonusPercent: number | null;
  bonusGuaranteed: boolean | null;
  signOnBonus: number | null;
  signOnRepaymentMonths: number | null;
  fullyDilutedShares: number | null;
}

export interface AskHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AskRequest {
  question: string;
  history: AskHistoryMessage[];
  dealContext: DealContext;
  documents: Array<{ id: string; name: string; pages: string[] }>;
  analysisToken: string;
}

export interface VerifiedCitation {
  quote: string;
  documentId: string;
  documentName: string;
  page: number;
}

export interface AskResult {
  answer: string;
  citations: VerifiedCitation[];
  notCovered: boolean;
  /** Citations removed because they could not be verified against the named document. */
  droppedCitations: number;
  /** Additional verified citations omitted beyond the three-citation display cap. */
  omittedCitations: number;
  receipt: Receipt;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
  /** Calls that were made and billed before the failure, when known. */
  calls?: ReceiptCall[];
}
