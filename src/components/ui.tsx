import { Info, TriangleAlert, CircleAlert } from "lucide-react";
import type { Severity } from "@/lib/types";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const SEVERITY_STYLES: Record<Severity, { label: string; className: string; Icon: typeof Info }> = {
  high: { label: "High priority", className: "border-brick/25 bg-brick-soft text-brick", Icon: TriangleAlert },
  medium: { label: "Medium", className: "border-amber/25 bg-amber-soft text-amber", Icon: CircleAlert },
  low: { label: "Low", className: "border-line bg-paper-deep text-ink-soft", Icon: Info },
  info: { label: "Context", className: "border-line bg-paper-deep text-ink-soft", Icon: Info },
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const style = SEVERITY_STYLES[severity] ?? SEVERITY_STYLES.info;
  const Icon = style.Icon;
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]",
        style.className,
        className,
      )}
    >
      <Icon aria-hidden="true" size={13} strokeWidth={2.4} />
      {style.label}
    </span>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cx("text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint", className)}>{children}</p>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={cx("animate-spin", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LensMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true" className={className}>
      <rect width="36" height="36" rx="10" fill="#17352C" />
      <circle cx="18" cy="18" r="8.4" stroke="#F5F1E8" strokeWidth="2.3" />
      <path d="M13.7 18.3l3 3 5.8-6.3" stroke="#74D9BC" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
