import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Activity, Banknote, ChevronRight, Clock, FilePen, FileWarning, Hourglass, HandCoins, Plus, UserRound } from "lucide-react";
import { getViewContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getDashboard } from "@/lib/db/queries/analytics";
import { formatINR, formatINRCompact } from "@/lib/money";
import { fmtDateTime } from "@/lib/fy";
import { AUDIT_ACTION } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/app/bits";
import { MhfLogo } from "@/components/app/mhf-logo";

export const metadata: Metadata = { title: "Dashboard" };

// "Soft" layout: rounded cards on the paper background, one dark hero card for the year's total.
const card = "min-w-0 rounded-[22px] bg-sheet p-5 shadow-[0_14px_34px_-20px_rgba(27,42,91,0.28)] sm:p-6";
const TONES = {
  approved: "bg-approved-bg text-approved",
  info: "bg-info-bg text-info",
  pending: "bg-pending-bg text-pending",
  rejected: "bg-rejected-bg text-rejected",
  redacted: "bg-redacted-bg text-redacted",
} as const;
const FUND_COLOR: Record<string, string> = { ZAKAT: "var(--color-fund-zakat)", GENERAL: "var(--color-info)", INTEREST: "var(--color-redacted)" };
const IST = "Asia/Kolkata";

export default async function DashboardPage() {
  const ctx = await getViewContext();
  const d = await getDashboard(ctx);
  const s = d.stats;
  const today = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: IST }).format(new Date());
  const change = s.disbursed.prev > 0n ? Math.round((Number(s.disbursed.cur - s.disbursed.prev) / Number(s.disbursed.prev)) * 100) : null;

  const tiles: { label: string; value: string; note?: string; href?: string; icon: LucideIcon; tone: keyof typeof TONES }[] = [
    ...(s.donations ? [{ label: "Donations received", value: formatINR(s.donations.cur), note: `${formatINRCompact(s.donations.prev)} last year`, href: "/donations", icon: HandCoins, tone: "approved" as const }] : []),
    { label: "Pending decision", value: d.attention.pending.toLocaleString("en-IN"), href: "/applications?status=COMMITTEE_REVIEW", icon: Hourglass, tone: "pending" },
    { label: "Approved, not paid", value: d.attention.toPay.toLocaleString("en-IN"), note: d.owedPaise != null ? `${formatINRCompact(d.owedPaise)} to pay` : undefined, href: "/applications?status=APPROVED,PARTIALLY_APPROVED,PAYMENT_PENDING", icon: Banknote, tone: "info" },
    { label: "Unfinished drafts", value: d.attention.drafts.toLocaleString("en-IN"), href: "/applications?status=DRAFT", icon: FilePen, tone: "redacted" },
    { label: "Missing documents", value: d.attention.missingDocs.toLocaleString("en-IN"), href: "/applications?pendingDocs=1", icon: FileWarning, tone: d.attention.missingDocs ? "rejected" : "approved" },
    ...(can(ctx, "payments.read") ? [{ label: "Cheques not cleared", value: d.attention.unclearedCheques.toLocaleString("en-IN"), note: "older than 30 days", href: "/payments/patients?uncleared30=1", icon: Clock, tone: d.attention.unclearedCheques ? "rejected" as const : "approved" as const }] : []),
  ];

  const maxPaid = Math.max(...d.paidByMonth.map((m) => m.paid), 0);
  const thisMonth = d.paidByMonth.at(-1)?.month;
  const funds = d.funds?.map((f) => ({ ...f, color: FUND_COLOR[f.type] ?? "var(--color-navy-400)" }));
  const inHand = funds?.reduce((t, f) => t + (f.balancePaise > 0n ? f.balancePaise : 0n), 0n) ?? 0n;

  return (
    <div className="space-y-6">
      <header className="xl:min-h-12 xl:pr-[var(--topbar-w)]">
        <p className="text-ui text-slate-body">{today}</p>
        <h1 className="mt-1 text-h1 text-navy-900">Assalamu Alaikum, {ctx.name.split(" ")[0]}</h1>
      </header>

      <div className="flex flex-wrap gap-6">
        <section aria-labelledby="hero" className={cn(card, "relative flex-[2_1_520px] overflow-hidden bg-navy-900 text-white")}>
          <MhfLogo inverse className="pointer-events-none absolute -top-10 -right-12 size-64 opacity-[0.07]" />
          <div className="relative flex h-full flex-col gap-4">
            <h2 id="hero" className="text-ui text-navy-200">Paid to patients · FY {ctx.fy}</h2>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-display tabular-nums">{formatINR(s.disbursed.cur)}</span>
              {change != null && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-label">{change >= 0 ? "↑" : "↓"} {Math.abs(change)}% on last year</span>
              )}
            </div>
            <dl className="flex flex-wrap gap-x-8 gap-y-3 text-ui text-navy-200">
              <div><dt className="sr-only">Cases</dt><dd><span className="block text-h2 tabular-nums text-white">{s.cases.cur.toLocaleString("en-IN")}</span>cases</dd></div>
              <div><dt className="sr-only">People helped</dt><dd><span className="block text-h2 tabular-nums text-white">{s.helped.cur.toLocaleString("en-IN")}</span>people helped</dd></div>
              {d.owedPaise != null && <div><dt className="sr-only">Still to pay</dt><dd><span className="block text-h2 tabular-nums text-white">{formatINR(d.owedPaise)}</span>still to pay</dd></div>}
            </dl>
            <div className="mt-auto flex flex-wrap gap-3 pt-1">
              {can(ctx, "applications.write") && (
                <Link href="/applications/new" className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-ui font-semibold text-navy-900 hover:bg-navy-50">
                  <Plus aria-hidden className="size-5" /> New application
                </Link>
              )}
              {can(ctx, "payments.write") && (
                <Link href="/payments" className="inline-flex h-12 items-center rounded-full border border-white/40 px-5 text-ui font-semibold text-white hover:bg-white/10">
                  Record a payment
                </Link>
              )}
            </div>
          </div>
        </section>

        {funds && (
          <section aria-labelledby="funds" className={cn(card, "flex-[1_1_300px]")}>
            <h2 id="funds" className="text-h3 text-navy-900">Funds</h2>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <FundRing funds={funds} total={inHand} />
              <ul className="min-w-40 flex-1 divide-y divide-paper">
                {funds.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 py-1.5 text-ui">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: f.color }} />
                    <span className="min-w-0 truncate text-slate-body">{f.name}</span>
                    {f.low && <span className="rounded-full bg-rejected-bg px-2 text-caption font-bold text-rejected">Low</span>}
                    <span className="ml-auto font-display font-bold whitespace-nowrap tabular-nums text-navy-900">{formatINR(f.balancePaise)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>

      {/* Two per row on a phone; full rows on wider screens (3 + 3, or 4 for a clerk), never one left alone. */}
      <div className={cn("grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3", tiles.length === 4 && "xl:grid-cols-4")}>
        {tiles.map((t) => (
          <Link key={t.label} href={t.href ?? "#"} className={cn(card, "flex flex-col gap-1.5 p-4 transition-shadow hover:shadow-[0_18px_40px_-20px_rgba(27,42,91,0.4)] sm:px-5")}>
            <span className="block font-display text-h2 font-extrabold tabular-nums text-navy-900 [overflow-wrap:anywhere] sm:text-[26px] sm:leading-[34px]">{t.value}</span>
            <span className="flex items-center gap-2 text-ui text-slate-body">
              <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full", TONES[t.tone])}><t.icon className="size-4" /></span>
              {t.label}
              <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-navy-400" />
            </span>
            {t.note && <span className={cn("mt-1 self-start whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption font-bold", TONES[t.tone])}>{t.note}</span>}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-6">
        <section aria-labelledby="bars" className={cn(card, "flex-[2_1_460px]")}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="bars" className="text-h3 text-navy-900">Paid each month</h2>
            <span className="text-label text-slate-body">FY {ctx.fy}</span>
          </div>
          {maxPaid === 0 ? (
            <p className="mt-6 text-ui text-slate-body">No payments recorded this year yet.</p>
          ) : (
            <div
              role="img"
              aria-label={`Amount paid each month this year; highest ${formatINR(BigInt(Math.round(maxPaid * 100)))}`}
              className="mt-5 grid h-56 items-end gap-2 sm:gap-3"
              style={{ gridTemplateColumns: `repeat(${d.paidByMonth.length}, minmax(0, 1fr))` }}
            >
              {d.paidByMonth.map((m) => (
                <div key={m.month} className="flex h-full flex-col items-center justify-end gap-2">
                  {/* On a phone only the current and the best month are labelled, so the labels do not overlap. */}
                  <span className={cn("text-caption tabular-nums", m.month === thisMonth ? "font-medium text-navy-700" : "text-slate-body", m.month !== thisMonth && m.paid !== maxPaid && "max-sm:invisible")}>
                    {m.paid > 0 ? formatINRCompact(BigInt(Math.round(m.paid * 100))) : ""}
                  </span>
                  <div
                    className={cn("w-full max-w-9 rounded-[10px]", m.month === thisMonth ? "bg-navy-700" : "bg-navy-200")}
                    style={{ height: `${Math.max((m.paid / maxPaid) * 150, m.paid > 0 ? 6 : 2)}px` }}
                  />
                  <span className="text-caption text-slate-body">{monthLabel(m.month)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {can(ctx, "applications.read") && (
          <section aria-labelledby="waiting" className={cn(card, "flex-[1_1_300px]")}>
            <h2 id="waiting" className="text-h3 text-navy-900">Waiting to be paid</h2>
            {d.waiting.length === 0 ? (
              <p className="mt-4 text-ui text-slate-body">Nothing is waiting. Every approved case has been paid.</p>
            ) : (
              <ul className="mt-3">
                {d.waiting.map((w) => (
                  <li key={w.id}>
                    <Link href={`/applications/${w.id}`} className="flex min-h-16 items-center gap-4 rounded-xl py-2 hover:bg-paper">
                      <span title="Date approved" className="flex size-13 shrink-0 flex-col items-center justify-center rounded-2xl bg-info-bg text-info">
                        <span className="text-h3 leading-none tabular-nums">{dayOf(w.since)}</span>
                        <span className="text-caption font-medium">{monthOf(w.since)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-ui font-semibold text-navy-900">{w.hospitalName ?? "Hospital not set"}</span>
                        <span className="block text-label break-words text-slate-body">Case <span className="font-mono">{w.caseNo}</span></span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-display text-ui font-bold whitespace-nowrap tabular-nums text-navy-900">{formatINR(w.duePaise)}</span>
                        <span className="block text-caption text-slate-body">to pay</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-navy-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {can(ctx, "applications.read") && (
        <section aria-labelledby="recent-cases" className={card}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="recent-cases" className="text-h3 text-navy-900">Recent cases</h2>
            <Link href="/applications" className="inline-flex h-10 items-center text-ui font-semibold text-info underline underline-offset-2 hover:text-navy-900">See all</Link>
          </div>
          {d.recentCases.length === 0 ? (
            <p className="mt-4 text-ui text-slate-body">No cases recorded yet.</p>
          ) : (
            <ul className="mt-2">
              {d.recentCases.map((c) => (
                <li key={c.id} className="border-t border-paper first:border-t-0">
                  <Link href={`/applications/${c.id}`} className="flex min-h-17 items-center gap-3 rounded-xl py-2 hover:bg-paper sm:gap-4">
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-2xl bg-navy-50 text-ui font-bold text-navy-700 sm:size-12">
                      {c.patient.isRedacted ? <UserRound className="size-5" /> : initials(c.patient.displayName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-ui font-semibold", c.patient.isRedacted ? "font-mono text-redacted" : "text-navy-900")}>{c.patient.displayName}</span>
                      <span className="flex min-w-0 text-label text-slate-body">
                        <span className="shrink-0 font-mono">{c.caseNo}</span>
                        <span className="truncate pl-1 max-sm:hidden">{c.diseaseName && `· ${c.diseaseName} `}{c.hospitalName && `· ${c.hospitalName}`}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-ui font-semibold tabular-nums text-navy-900">{formatINR(c.approvedPaise)}</span>
                      <StatusBadge status={c.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {d.recent && (
        <section aria-labelledby="activity" className={card}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="activity" className="text-h3 text-navy-900">Recent activity</h2>
            <Link href="/activity" className="inline-flex h-10 items-center text-ui font-semibold text-info underline underline-offset-2 hover:text-navy-900">Activity log</Link>
          </div>
          {d.recent.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 text-ui text-slate-body"><Activity aria-hidden className="size-4" /> No activity recorded yet.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {d.recent.slice(0, 6).map((r) => (
                <li key={r.id} className="flex gap-3">
                  <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-navy-400 ring-4 ring-navy-50" />
                  <span className="min-w-0 text-ui">
                    <span className="text-navy-900">{r.summary ?? AUDIT_ACTION[r.action]}</span>
                    <span className="block text-label text-slate-body">{r.actor} · {fmtDateTime(r.at)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

/** Fund balances as a ring; negative balances count as empty. */
function FundRing({ funds, total }: { funds: { id: string; name: string; balancePaise: bigint; color: string }[]; total: bigint }) {
  const C = 2 * Math.PI * 60;
  let at = 0;
  const parts = total > 0n
    ? funds.filter((f) => f.balancePaise > 0n).map((f) => {
        const len = (Number(f.balancePaise) / Number(total)) * C;
        const part = { id: f.id, color: f.color, dash: `${Math.max(len - 4, 1)} ${C}`, offset: -at };
        at += len;
        return part;
      })
    : [];
  return (
    <svg viewBox="0 0 160 160" className="size-32 shrink-0" role="img" aria-label={`Money in hand: ${formatINR(total)}, ${funds.map((f) => `${f.name} ${formatINR(f.balancePaise)}`).join(", ")}`}>
      <circle cx="80" cy="80" r="60" fill="none" stroke="var(--color-navy-50)" strokeWidth="18" />
      <g transform="rotate(-90 80 80)">
        {parts.map((p) => <circle key={p.id} cx="80" cy="80" r="60" fill="none" stroke={p.color} strokeWidth="18" strokeLinecap="round" strokeDasharray={p.dash} strokeDashoffset={p.offset} />)}
      </g>
      <text x="80" y="74" textAnchor="middle" className="fill-slate-body text-[13px]">in hand</text>
      <text x="80" y="98" textAnchor="middle" className="fill-navy-900 text-[20px] font-semibold">{formatINRCompact(total)}</text>
    </svg>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const monthLabel = (ym: string) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
const dayOf = (d: Date) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", timeZone: IST }).format(d);
const monthOf = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: IST }).format(d);
