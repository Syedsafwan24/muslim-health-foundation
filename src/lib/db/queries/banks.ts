import "server-only";
import { includeDeleted, prisma, type DB, type Tx } from "@/lib/db";
import { LIVE_PAYMENT } from "./shared";

/** Money that is in no bank account. Its row on the Banks page, and its value in the bank filter. */
export const CASH_IN_HAND = "cash";
export const CASH_LABEL = "Cash in hand";

/** Where an entry's money sits: cash, or an entry that names no bank, is cash in hand. */
export const heldIn = (bankId: string | null, mode?: string) => (mode === "CASH" || !bankId ? CASH_IN_HAND : bankId);

type Held = Map<string, Map<string, bigint>>;

/**
 * What every account holds of every fund: donations in, payments and expenses out, transfers between.
 * Opening balances have no bank, so they start as cash in hand until they are moved. Computed, never
 * stored; a fund's amounts add up to fundBalance() (test/banks.test.ts).
 */
export async function bankHoldings(db: DB | Tx = prisma): Promise<Held> {
  const [funds, donations, payments, expenses, transfers] = await Promise.all([
    db.fund.findMany({ select: { id: true, openingBalancePaise: true } }),
    db.donation.groupBy({ by: ["bankId", "fundId", "mode"], where: { cancelledAt: null }, _sum: { amountPaise: true } }),
    db.payment.groupBy({ by: ["bankId", "fundId", "mode"], where: LIVE_PAYMENT, _sum: { amountPaise: true } }),
    db.expense.groupBy({ by: ["bankId", "fundId", "mode"], _sum: { amountPaise: true } }),
    db.bankTransfer.groupBy({ by: ["fromBankId", "toBankId", "fundId"], _sum: { amountPaise: true } }),
  ]);
  const held: Held = new Map();
  const add = (bank: string, fund: string, paise: bigint) => {
    const row = held.get(bank) ?? new Map<string, bigint>();
    row.set(fund, (row.get(fund) ?? 0n) + paise);
    held.set(bank, row);
  };
  for (const f of funds) add(CASH_IN_HAND, f.id, f.openingBalancePaise);
  for (const d of donations) add(heldIn(d.bankId, d.mode), d.fundId, d._sum.amountPaise ?? 0n);
  for (const p of payments) add(heldIn(p.bankId, p.mode), p.fundId, -(p._sum.amountPaise ?? 0n));
  for (const e of expenses) add(heldIn(e.bankId, e.mode), e.fundId, -(e._sum.amountPaise ?? 0n));
  for (const t of transfers) {
    add(heldIn(t.fromBankId), t.fundId, -(t._sum.amountPaise ?? 0n));
    add(heldIn(t.toBankId), t.fundId, t._sum.amountPaise ?? 0n);
  }
  return held;
}

export const bankLabel = (b: { name: string; branch: string | null } | null) => (b ? (b.branch ? `${b.name}, ${b.branch}` : b.name) : CASH_LABEL);

/** The Banks page: one row per account with what it holds of each fund. */
export async function bankOverview() {
  const [held, banks, funds, uncleared, transfers] = await Promise.all([
    bankHoldings(),
    prisma.bank.findMany({ orderBy: [{ isOwnAccount: "desc" }, { name: "asc" }] }),
    prisma.fund.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, type: true, isActive: true } }),
    prisma.payment.groupBy({ by: ["bankId"], where: { status: { in: ["ISSUED", "PENDING"] }, mode: "CHEQUE" }, _sum: { amountPaise: true }, _count: true }),
    prisma.bankTransfer.findMany({ orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }], take: 50, include: { fromBank: true, toBank: true, fund: { select: { name: true } } } }),
  ]);
  const uses = (id: string) => held.has(id);
  const row = (id: string) => {
    const byFund = Object.fromEntries(funds.map((f) => [f.id, held.get(id)?.get(f.id) ?? 0n]));
    return { byFund, totalPaise: Object.values(byFund).reduce((s, v) => s + v, 0n) };
  };
  const accounts = [
    // The trust's own accounts always show; another bank only once money is recorded against it.
    ...banks.filter((b) => b.isOwnAccount || uses(b.id)).map((b) => {
      const u = uncleared.find((x) => x.bankId === b.id);
      return { id: b.id, name: b.name, branch: b.branch, accountLast4: b.accountLast4, isOwnAccount: b.isOwnAccount, unclearedCount: u?._count ?? 0, unclearedPaise: u?._sum.amountPaise ?? 0n, ...row(b.id) };
    }),
    { id: CASH_IN_HAND, name: CASH_LABEL, branch: null, accountLast4: null, isOwnAccount: true, unclearedCount: 0, unclearedPaise: 0n, ...row(CASH_IN_HAND) },
  ];
  return {
    // An inactive fund keeps its column only while it still holds money somewhere.
    funds: funds.filter((f) => f.isActive || accounts.some((a) => a.byFund[f.id] !== 0n)),
    accounts,
    transfers: transfers.map((t) => ({ id: t.id, date: t.transferDate, from: bankLabel(t.fromBank), to: bankLabel(t.toBank), fundName: t.fund.name, amountPaise: t.amountPaise, note: t.note })),
  };
}

/** Bank choices for the filter on the Payments page, deleted ones included so old entries stay findable. */
export async function bankFilterOptions() {
  const banks = await prisma.bank.findMany({ where: includeDeleted, orderBy: [{ isOwnAccount: "desc" }, { name: "asc" }] });
  return [...banks.map((b) => ({ value: b.id, label: bankLabel(b) })), { value: CASH_IN_HAND, label: CASH_LABEL }];
}
