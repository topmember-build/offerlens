export function fmtUSD(value: number, options: { cents?: boolean; compact?: boolean } = {}): string {
  if (!Number.isFinite(value)) return "n/a";
  const { cents = false, compact = false } = options;
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (compact) {
    if (abs >= 999_500_000) return `${sign}$${trimFixed(abs / 1_000_000_000, 2)}B`;
    if (abs >= 999_500) return `${sign}$${trimFixed(abs / 1_000_000, 2)}M`;
    if (abs >= 1_000) return `${sign}$${trimFixed(abs / 1_000, abs >= 100_000 ? 0 : 1)}K`;
  }
  const digits = cents ? 2 : 0;
  return `${sign}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function fmtCostUSD(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
  if (value === 0) return "$0.0000";
  if (Math.abs(value) < 0.0001) return value > 0 ? "<$0.0001" : ">-$0.0001";
  return `${value < 0 ? "-" : ""}$${Math.abs(value).toFixed(4)}`;
}

export function fmtNumber(value: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(value)) return "n/a";
  return value.toLocaleString("en-US", { maximumFractionDigits: maxFractionDigits });
}

export function trimFixed(value: number, digits: number): string {
  // Only strip zeros that sit after a decimal point: 10.00 -> "10", but
  // 250 at 0 digits must stay "250" (stripping there would turn $250K into $25K).
  return value.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Whole-month count for legal/notice periods, e.g. 12 -> "12 months". */
export function fmtMonthCount(months: number): string {
  if (!Number.isFinite(months)) return "n/a";
  const rounded = Math.round(months);
  return `${fmtNumber(rounded, 0)} month${rounded === 1 ? "" : "s"}`;
}

export function fmtPctNumber(value: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(value)) return "n/a";
  return `${trimFixed(value, maxFractionDigits)}%`;
}

export function fmtPercentFraction(fraction: number, digits = 0): string {
  if (!Number.isFinite(fraction)) return "n/a";
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** Convert 0.075 (a percent value, as stored in extraction) to "0.075%". */
export function fmtOwnershipPct(percentValue: number): string {
  if (!Number.isFinite(percentValue)) return "n/a";
  if (percentValue >= 1) return `${trimFixed(percentValue, 2)}%`;
  return `${trimFixed(percentValue, 4)}%`;
}

export function fmtDateISO(iso: string | null | undefined): string {
  if (!iso) return "n/a";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function fmtMonths(months: number | null | undefined): string {
  if (months === null || months === undefined || !Number.isFinite(months)) return "n/a";
  const rounded = Math.round(months);
  if (rounded < 12) return `${rounded} month${rounded === 1 ? "" : "s"}`;
  if (rounded % 12 === 0) return `${rounded / 12} year${rounded === 12 ? "" : "s"}`;
  const years = Math.floor(rounded / 12);
  const rem = rounded % 12;
  return `${years} yr ${rem} mo`;
}

export function fmtYearsMonths(months: number): string {
  const rounded = Math.round(months);
  const years = Math.floor(rounded / 12);
  const rem = rounded % 12;
  if (years === 0) return `${rem} mo`;
  if (rem === 0) return `${years} yr`;
  return `${years} yr ${rem} mo`;
}

export function fmtTokens(n: number): string {
  if (!Number.isFinite(n)) return "n/a";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return String(n);
}

export function fmtLatency(ms: number): string {
  if (!Number.isFinite(ms)) return "n/a";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function fmtModelName(model: string): string {
  return model.replace(/^accounts\/fireworks\/(models|routers)\//, "").replace(/^models\//, "");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${fmtNumber(count, 0)} ${count === 1 ? singular : plural}`;
}

/**
 * Model prose occasionally contains typographic dashes: em dash (U+2014),
 * horizontal bar (U+2015), figure dash (U+2012), en dash (U+2013), or a Unicode
 * minus sign (U+2212). OfferLens UI copy uses only plain ASCII punctuation.
 * A spaced em dash or horizontal bar becomes a comma; an unspaced one becomes a
 * hyphen. Other dash-like characters become plain hyphens.
 */
export function normalizeProseDashes(text: string): string {
  return text
    .replace(/[ \t]*[\u2014\u2015][ \t]*/g, (match) => (/[ \t]/.test(match) ? ", " : "-"))
    .replace(/[\u2010-\u2013\u2212]/g, "-");
}
