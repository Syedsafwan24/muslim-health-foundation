import { formatPhone, normalizePhone } from "@/lib/phone";
import Link from "next/link";
import type { ApplicationStatus, PaymentStatus } from "@prisma/client";
import { EyeOff, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatINR } from "@/lib/money";
import { STATUS_LABEL } from "@/lib/applications/transitions";
import { PAYMENT_STATUS } from "@/lib/labels";
import type { PersonRef } from "@/lib/redact";

// Small presentational pieces from docs/04 §7. Server-safe (no hooks).

export function MoneyText({ paise, className, muted }: { paise: bigint | null | undefined; className?: string; muted?: boolean }) {
  return (
    <span className={cn("font-display font-bold tabular-nums tracking-[-0.01em] whitespace-nowrap", paise != null && paise < 0n && "text-rejected", muted && paise == null && "text-slate-body", className)}>
      {formatINR(paise)}
    </span>
  );
}

type Tone = "slate" | "pending" | "pending-outline" | "info" | "approved" | "rejected" | "redacted";
const TONE: Record<Tone, string> = {
  slate: "bg-navy-50 text-slate-body border-rule",
  pending: "bg-pending-bg text-pending border-transparent",
  "pending-outline": "bg-sheet text-pending border-pending",
  info: "bg-info-bg text-info border-transparent",
  approved: "bg-approved-bg text-approved border-transparent",
  rejected: "bg-rejected-bg text-rejected border-transparent",
  redacted: "bg-redacted-bg text-redacted border-transparent",
};

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-badge border px-2.5 py-0.5 text-caption font-bold whitespace-nowrap", TONE[tone], className)}>
      {children}
    </span>
  );
}

const STATUS_TONE: Record<ApplicationStatus, Tone> = {
  DRAFT: "slate",
  SUBMITTED: "pending",
  UNDER_VERIFICATION: "pending",
  COMMITTEE_REVIEW: "pending",
  DEFERRED: "pending",
  ON_HOLD: "pending-outline",
  APPROVED: "info",
  PARTIALLY_APPROVED: "info",
  PAYMENT_PENDING: "info",
  PAID: "approved",
  CLOSED: "approved",
  REJECTED: "rejected",
};

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}

const PAY_TONE: Record<PaymentStatus, Tone> = { PENDING: "pending", ISSUED: "pending", CLEARED: "approved", BOUNCED: "rejected", CANCELLED: "rejected" };
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Pill tone={PAY_TONE[status]}>{PAYMENT_STATUS[status]}</Pill>;
}

/** The redacted-hue alias chip: ▣ P-000412. */
export function AliasChip({ code, className }: { code: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-redacted-bg px-2 py-0.5 font-mono text-mono-sm text-redacted", className)}>
      <EyeOff aria-hidden className="size-3" />
      {code}
      <span className="sr-only">(identity hidden)</span>
    </span>
  );
}

/** The single place identity is rendered: a name, or the alias chip. */
export function PersonCell({ person, href }: { person: PersonRef; href?: string }) {
  if (person.isRedacted) return <AliasChip code={person.personCode} />;
  const inner = (
    <span className="flex flex-col leading-tight">
      <span className="font-medium text-navy-900">{person.displayName}</span>
      <span className="font-mono text-caption text-slate-body">{person.personCode}</span>
    </span>
  );
  return href ? <Link href={href} className="hover:underline">{inner}</Link> : inner;
}

const RULE_BG = {
  navy: "bg-navy-700", approved: "bg-approved", pending: "bg-pending", rejected: "bg-rejected",
  info: "bg-info", redacted: "bg-redacted", zakat: "bg-fund-zakat", none: "bg-rule",
} as const;

/** A rounded floating sheet ("Soft" design); a coloured dot beside the title carries the meaning. */
export function SheetPanel({
  title, action, rule = "navy", children, className, bodyClassName,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  rule?: "navy" | "approved" | "pending" | "rejected" | "info" | "redacted" | "zakat" | "none";
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-sheet bg-sheet shadow-sheet", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-1 sm:px-6">
          {title && (
            <h3 className="flex min-w-0 items-center gap-2.5 text-h3 text-navy-900">
              {rule !== "navy" && rule !== "none" && <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", RULE_BG[rule])} />}
              {title}
            </h3>
          )}
          {action}
        </header>
      )}
      <div className={cn("p-5 sm:px-6", bodyClassName)}>{children}</div>
    </section>
  );
}

const STAT_TONE = {
  navy: "bg-navy-50 text-navy-700", approved: "bg-approved-bg text-approved", pending: "bg-pending-bg text-pending",
  info: "bg-info-bg text-info", zakat: "bg-[#F6F0E1] text-fund-zakat", rejected: "bg-rejected-bg text-rejected",
} as const;

/** Icon in a tinted circle, big figure, label beneath, optional note chip in the same tint. */
export function StatCard({ label, value, delta, rule = "navy", href, icon: Icon }: { label: string; value: React.ReactNode; delta?: React.ReactNode; rule?: keyof typeof STAT_TONE; href?: string; icon?: LucideIcon }) {
  const body = (
    <SheetPanel className="h-full" bodyClassName="flex h-full flex-col gap-1.5 p-4 sm:px-5">
      {/* Sized so ₹ crore amounts still fit a narrow card (two per row on a phone); long values wrap. */}
      <span className="block font-display text-h2 font-extrabold tabular-nums tracking-[-0.02em] text-navy-900 [overflow-wrap:anywhere] sm:text-[26px] sm:leading-[34px]">{value}</span>
      <span className="flex items-center gap-2 text-ui text-slate-body">
        {Icon && <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full", STAT_TONE[rule])}><Icon className="size-4" /></span>}
        {label}
      </span>
      {delta && <span className={cn("mt-1 self-start rounded-badge px-2.5 py-0.5 text-caption font-bold", STAT_TONE[rule])}>{delta}</span>}
    </SheetPanel>
  );
  return href ? <Link href={href} className="block h-full rounded-sheet transition-transform hover:-translate-y-0.5">{body}</Link> : body;
}

/** Male / female split as two labelled counts with a proportion bar. */
export function GenderCard({ male, female, other = 0 }: { male: number; female: number; other?: number }) {
  const total = male + female + other;
  const malePct = total ? Math.round((male * 100) / total) : 0;
  const otherPct = total ? Math.round((other * 100) / total) : 0;
  // Female takes the remainder so the shares always add up to 100%.
  const femalePct = total ? 100 - malePct - otherPct : 0;
  return (
    <SheetPanel className="h-full" bodyClassName="p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="font-display text-[26px] leading-[34px] font-extrabold tabular-nums text-navy-900">{male.toLocaleString("en-IN")}</div>
          <div className="mt-1 flex items-center gap-1.5 text-label text-slate-body"><span aria-hidden className="size-2 rounded-full bg-navy-700" />Male · {malePct}%</div>
        </div>
        <div>
          <div className="font-display text-[26px] leading-[34px] font-extrabold tabular-nums text-navy-900">{female.toLocaleString("en-IN")}</div>
          <div className="mt-1 flex items-center gap-1.5 text-label text-slate-body"><span aria-hidden className="size-2 rounded-full bg-info" />Female · {femalePct}%</div>
        </div>
      </div>
      <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-navy-50" role="img" aria-label={`${malePct}% male, ${femalePct}% female`}>
        <div className="bg-navy-700" style={{ width: `${malePct}%` }} />
        <div className="bg-info" style={{ width: `${femalePct}%` }} />
      </div>
      {other > 0 && <div className="mt-2 text-caption text-slate-body">{other} other</div>}
    </SheetPanel>
  );
}

export function Delta({ cur, prev, money, suffix = "vs last FY" }: { cur: number | bigint; prev: number | bigint; money?: boolean; suffix?: string }) {
  const d = typeof cur === "bigint" ? (cur as bigint) - (prev as bigint) : (cur as number) - (prev as number);
  const positive = typeof d === "bigint" ? d >= 0n : d >= 0;
  const text = money ? formatINR(d as bigint) : String(d);
  return (
    <span className={positive ? "text-approved" : "text-rejected"}>
      {positive ? "+" : ""}
      {text} <span className="text-slate-body">{suffix}</span>
    </span>
  );
}

/** Two related values in one table cell, the second smaller underneath, so wide tables still fit a small screen. */
export function TwoLines({ top, under }: { top: React.ReactNode; under?: React.ReactNode }) {
  return <span className="block">{top}{under && <span className="block text-caption font-normal text-slate-body [overflow-wrap:anywhere]">{under}</span>}</span>;
}

/** Switches between the pages of one section, as a row of pills under the title. `active` is the current tab's href. */
export function PillTabs({ label, active, tabs }: { label: string; active: string; tabs: { label: string; href: string }[] }) {
  return (
    <nav aria-label={label} className="mb-[22px] flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-sheet p-1 shadow-sheet">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined}
          className={cn("rounded-full px-4 py-2 text-ui font-bold whitespace-nowrap", active === t.href ? "bg-navy-700 text-white" : "text-slate-body hover:bg-navy-50 hover:text-navy-900")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function EmptyState({ icon: Icon, children, action }: { icon: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <Icon aria-hidden className="size-8 text-navy-400" />
      <p className="max-w-[68ch] text-body text-slate-body">{children}</p>
      {action}
    </div>
  );
}

export function PageHeader({ title, meta, actions, back, actionsAlign = "end", tile }: { title: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string }; actionsAlign?: "start" | "end"; tile?: React.ReactNode }) {
  return (
    <div className="mb-[22px] flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      {/* On wide screens the top bar floats in the top-right corner; --topbar-w keeps the title clear of it. */}
      <div className="min-w-0 xl:basis-full xl:pr-[var(--topbar-w,0px)]">
        {back && (
          <Link href={back.href} className="-my-2 inline-block py-2 text-label font-bold text-info hover:underline">
            ‹ {back.label}
          </Link>
        )}
        <div className="flex items-center gap-4">
          {tile && <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-[16px] bg-sheet font-display text-h3 font-extrabold text-navy-700 shadow-sheet">{tile}</span>}
          <div className="min-w-0">
            <h1 className="text-h1 text-navy-900">{title}</h1>
            {meta && <div className="mt-1.5 flex flex-wrap items-center gap-2 text-label text-slate-body">{meta}</div>}
          </div>
        </div>
      </div>
      {actions && <div className={cn("flex flex-wrap items-center gap-2.5", actionsAlign === "end" ? "xl:ml-auto" : "xl:basis-full")} data-print-hide>{actions}</div>}
    </div>
  );
}

/** Label/value pair for read-only blocks. */
export function Field({ label, children, mono, className }: { label: string; children: React.ReactNode; mono?: boolean; className?: string }) {
  const empty = children == null || children === "" || children === false;
  return (
    // Phones: label left, value right on one hairline row; wider screens stack the label above.
    <div className={cn("max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4 max-sm:border-b max-sm:border-paper max-sm:pb-2", className)}>
      <dt className="shrink-0 text-caption text-slate-body">{label}</dt>
      <dd className={cn("mt-0.5 min-w-0 text-ui text-navy-900 break-words max-sm:text-right", mono && "font-mono text-mono-sm", empty && "text-slate-body")}>{empty ? "—" : children}</dd>
    </div>
  );
}

/** Fund balance with its spend proportion. */
export function FundBar({ name, type, balancePaise, committedPct, low }: { name: string; type: string; balancePaise: bigint; committedPct: number; low: boolean }) {
  const color = type === "ZAKAT" ? "bg-fund-zakat" : type === "INTEREST" ? "bg-redacted" : "bg-info";
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 sm:grid-cols-[auto_1fr_auto]">
      <div className="col-span-2 sm:col-span-1">
        <div className="text-caption text-slate-body">{name}</div>
        <MoneyText paise={balancePaise} className={cn("text-[28px] leading-9 font-extrabold tracking-[-0.02em]", balancePaise < 0n ? "text-rejected" : "text-navy-900")} />
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-navy-50 sm:mt-5" role="img" aria-label={`${committedPct}% paid or promised`}>
        <div className={cn("h-full rounded-full", color)} style={{ width: `${committedPct}%` }} />
      </div>
      <div className="flex items-center gap-2 text-caption font-bold whitespace-nowrap text-navy-900 sm:mt-5">
        {committedPct}% paid or promised
        {low && <Pill tone="rejected">Running low</Pill>}
      </div>
    </div>
  );
}

/** A phone number older users can tap to call. Hidden (redacted) values stay plain text. */
export function Tel({ value }: { value?: string | null }) {
  if (!value) return null;
  const digits = value.replace(/[^\d+]/g, "");
  if (digits.length < 6) return <>{value}</>;
  return <a href={`tel:${digits}`} className="text-info underline underline-offset-2 hover:text-navy-900">{value}</a>;
}

/** A donor's mobile that opens a WhatsApp chat. Numbers that cannot be read as a mobile stay plain text. */
export function WhatsApp({ phone }: { phone?: string | null }) {
  if (!phone) return <>—</>;
  const full = normalizePhone(phone);
  if (!full) return <span className="whitespace-nowrap tabular-nums">{phone}</span>;
  return (
    <a href={`https://wa.me/${full.slice(1)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${formatPhone(full)}`} className="whitespace-nowrap tabular-nums text-info underline underline-offset-2 hover:text-navy-900">
      {formatPhone(full)}
    </a>
  );
}
