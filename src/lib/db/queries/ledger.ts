import "server-only";
import { can } from "@/lib/auth/permissions";
import { fyBounds } from "@/lib/fy/db";
import { prisma } from "@/lib/db";
import { bookRef, EXPENSE_CATEGORY, PAYMENT_MODE } from "@/lib/labels";
import type { readParams } from "@/lib/params";
import type { ViewContext } from "@/lib/redact";
import { bankLabel, CASH_IN_HAND, heldIn } from "./banks";
import { donationFilters, expenseFilters, listDonations, listExpenses } from "./donations";
import { listPayments, paymentFilters } from "./payments";
import { pageArgs, PAGE_SIZE } from "./shared";

export const MONEY_KIND = { DONATION: "Donation", PAYMENT: "Payment to patient", EXPENSE: "Expense", TRANSFER: "Moved between accounts" } as const;
export type MoneyKind = keyof typeof MONEY_KIND;

export type LedgerRow = {
  id: string; kind: MoneyKind; href?: string; date: Date; number: string | null;
  /** Donor, hospital or payee, or what the expense was for. Already redacted. */
  name: string; detail: string | null; fundName: string; bank: string; mode: string;
  inPaise: bigint | null; outPaise: bigint | null;
};

const SORT = {
  date: (r: LedgerRow) => r.date.getTime(),
  kind: (r: LedgerRow) => MONEY_KIND[r.kind],
  number: (r: LedgerRow) => r.number,
  name: (r: LedgerRow) => r.name, // the name on screen, so a hidden one never steers the order
  fund: (r: LedgerRow) => r.fundName,
  bank: (r: LedgerRow) => r.bank,
  mode: (r: LedgerRow) => r.mode,
  in: (r: LedgerRow) => r.inPaise,
  out: (r: LedgerRow) => r.outPaise,
} satisfies Record<string, (r: LedgerRow) => string | number | bigint | null>;
export const LEDGER_SORTS = Object.keys(SORT).flatMap((k) => [k, `-${k}`]);

/**
 * All money in and out in one list: donations, payments to patients and expenses, each only if the
 * role may read it, through its own redacted query. Cancelled and bounced entries moved no money and
 * are left out. Filtered by one account, moves in and out of it are listed too, so In − Out explains
 * what the Banks page shows for it.
 * ponytail: the matching rows are merged, sorted and paged in memory; fine for a few thousand a year,
 * move to a SQL UNION if the list gets slow.
 */
export async function listLedger(ctx: ViewContext, p: Awaited<ReturnType<typeof readParams>>, opts: { page?: number; all?: boolean } = {}) {
  const kind = p.oneOf("type", Object.keys(MONEY_KIND) as MoneyKind[]);
  const bank = p.str("bank");
  const want = (k: MoneyKind) => !kind || kind === k;
  const all = { all: true, sort: undefined, page: undefined };
  const pf = paymentFilters(p, ctx);
  const [donations, payments, expenses, transfers] = await Promise.all([
    want("DONATION") && can(ctx, "donations.read") ? listDonations(ctx, { ...donationFilters(p, ctx), ...all }) : null,
    // The bank filter is applied below, where cash in hand counts as an account.
    want("PAYMENT") && can(ctx, "payments.read") ? listPayments(ctx, { ...pf, ...all, bankId: undefined, status: ["PENDING", "ISSUED", "CLEARED"] }) : null,
    want("EXPENSE") && can(ctx, "expenses.read") ? listExpenses(ctx, { ...expenseFilters(p, ctx), ...all }) : null,
    bank && want("TRANSFER") && !pf.q && !pf.mode && can(ctx, "funds.read") ? transfersOf(bank, pf) : [],
  ]);

  const at = (r: { bankId: string | null; mode: string }) => !bank || heldIn(r.bankId, r.mode) === bank;
  const bankName = (r: { bankId: string | null; bankName: string | null; mode: string }) => (heldIn(r.bankId, r.mode) === CASH_IN_HAND ? (r.mode === "CASH" ? "Cash" : "Not recorded") : r.bankName ?? "");
  const rows: LedgerRow[] = [
    ...(donations?.rows ?? []).filter((d) => !d.cancelled && at(d)).map((d): LedgerRow => ({
      id: d.id, kind: "DONATION", href: `/donations/${d.id}`, date: d.donationDate, number: d.receiptNo, name: d.donorName, detail: bookRef(d),
      fundName: d.fundName, bank: bankName(d), mode: PAYMENT_MODE[d.mode], inPaise: d.amountPaise, outPaise: null,
    })),
    ...(payments?.rows ?? []).filter(at).map((d): LedgerRow => ({
      id: d.id, kind: "PAYMENT", href: `/payments/${d.id}`, date: d.paymentDate, number: d.voucherNo, name: d.hospitalName ?? (d.payeeName === undefined ? "Hidden" : d.payeeName ?? "—"),
      detail: [d.caseNo, d.isReversal && "Reversal"].filter(Boolean).join(" · "), fundName: d.fundName, bank: bankName(d), mode: PAYMENT_MODE[d.mode], inPaise: null, outPaise: d.amountPaise,
    })),
    ...(expenses?.rows ?? []).filter(at).map((d): LedgerRow => ({
      id: d.id, kind: "EXPENSE", date: d.expenseDate, number: d.voucherNo, name: d.description, detail: d.paidTo ?? EXPENSE_CATEGORY[d.category],
      fundName: d.fundName, bank: bankName(d), mode: PAYMENT_MODE[d.mode], inPaise: null, outPaise: d.amountPaise,
    })),
    ...transfers,
  ];

  const s = p.oneOf("sort", LEDGER_SORTS) ?? "-date";
  const key = SORT[s.replace(/^-/, "") as keyof typeof SORT];
  const sign = s.startsWith("-") ? -1 : 1;
  rows.sort((a, b) => {
    const x = key(a), y = key(b);
    if (x === y) return b.date.getTime() - a.date.getTime();
    if (x == null) return 1; // blanks last either way
    if (y == null) return -1;
    return (typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y), "en-IN", { numeric: true, sensitivity: "base" }) : x < y ? -1 : 1) * sign;
  });

  const sum = (k: MoneyKind) => rows.filter((r) => r.kind === k).reduce((t, r) => t + (r.outPaise ?? 0n), 0n);
  const inPaise = rows.reduce((t, r) => t + (r.inPaise ?? 0n), 0n);
  const outPaise = rows.reduce((t, r) => t + (r.outPaise ?? 0n), 0n);
  const page = opts.page ?? 1;
  const { skip, take } = pageArgs(page);
  return {
    rows: opts.all ? rows : rows.slice(skip, skip + take), total: rows.length, page, pageSize: PAGE_SIZE,
    stats: { inPaise, outPaise, patientsPaise: sum("PAYMENT"), expensesPaise: sum("EXPENSE") },
    redacted: ctx.meetingMode || rows.some((r) => r.name === "Hidden" || r.name === "Anonymous donor"),
  };
}

async function transfersOf(bank: string, f: ReturnType<typeof paymentFilters>): Promise<LedgerRow[]> {
  const id = bank === CASH_IN_HAND ? null : bank;
  const year = f.fy ? await fyBounds(f.fy) : null;
  const rows = await prisma.bankTransfer.findMany({
    where: {
      OR: [{ fromBankId: id }, { toBankId: id }], fundId: f.fundId,
      AND: [{ transferDate: { gte: year?.start, lt: year?.end } }, { transferDate: { gte: f.from, lt: f.to } }, { amountPaise: { gte: f.minPaise ?? undefined, lt: f.maxPaise ?? undefined } }],
    },
    include: { fromBank: true, toBank: true, fund: { select: { name: true } } },
  });
  return rows.map((t) => {
    const out = t.fromBankId === id;
    return {
      id: t.id, kind: "TRANSFER", date: t.transferDate, number: null, name: out ? `To ${bankLabel(t.toBank)}` : `From ${bankLabel(t.fromBank)}`, detail: t.note,
      fundName: t.fund.name, bank: bankLabel(out ? t.fromBank : t.toBank), mode: "Transfer", inPaise: out ? null : t.amountPaise, outPaise: out ? t.amountPaise : null,
    };
  });
}
