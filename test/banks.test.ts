// Money the way staff see it: the receipt book, which bank holds what, the all-money list,
// deleting a wrong donation, and the numbers on people. Real actions against the test database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@prisma/client";

const session = { user: { id: "", role: "ACCOUNTANT" as Role } };
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => session), verifyPassword: vi.fn(async (_u: string, p: string) => p === "right"), signOut: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { prisma } = await import("@/lib/db");
const { saveReceiptBook } = await import("@/app/(app)/donations/actions");
const { createExpense } = await import("@/app/(app)/expenses/actions");
const { moveMoney, undoMove } = await import("@/app/(app)/banks/actions");
const { deleteDonation, deleteDonor, deleteFund } = await import("@/app/(app)/delete-actions");
const { bankHoldings, CASH_IN_HAND } = await import("@/lib/db/queries/banks");
const { fundBalance, listFunds } = await import("@/lib/db/queries/funds");
const { listLedger } = await import("@/lib/db/queries/ledger");
const { listApplications } = await import("@/lib/db/queries/applications");
const { getViewContext } = await import("@/lib/auth/context");
const { readParams } = await import("@/lib/params");
const { formatPhone, normalizePhone, whatsappUrl } = await import("@/lib/phone");
const { parsePersonNo } = await import("@/lib/person-no");
const { toDateInput } = await import("@/lib/fy");

const as = async (role: Role) => { session.user.id = (await prisma.user.findFirstOrThrow({ where: { role } })).id; session.user.role = role; };
const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => { if (!r.ok) throw new Error(r.error); return r.data; };
const why = (r: { ok: boolean; error?: string }) => (r.ok ? "" : r.error ?? "");
const stamp = Date.now().toString(36).toUpperCase();
const today = toDateInput(new Date());
const held = async (bank: string, fund: string) => (await bankHoldings()).get(bank)?.get(fund) ?? 0n;

let general = "", bank = "", other = "";
beforeAll(async () => {
  await prisma.setting.upsert({ where: { key: "meetingMode.global" }, create: { key: "meetingMode.global", value: false }, update: { value: false } });
  general = (await prisma.fund.findFirstOrThrow({ where: { type: "GENERAL", isActive: true } })).id;
  bank = (await prisma.bank.create({ data: { name: `Test bank ${stamp}`, isOwnAccount: true } })).id;
  other = (await prisma.bank.create({ data: { name: `Second bank ${stamp}`, isOwnAccount: true } })).id;
});
beforeEach(() => as("ACCOUNTANT"));
afterAll(() => prisma.$disconnect());

it("understands donor numbers from India and the Gulf", () => {
  expect(normalizePhone("98765 43210")).toBe("+919876543210");
  expect(normalizePhone("+971 050 123 4567")).toBe("+971501234567");
  expect(normalizePhone("00966501234567")).toBe("+966501234567");
  expect(normalizePhone("+447911123456")).toBe("+447911123456");
  expect(normalizePhone("12345")).toBeNull();
  expect(formatPhone("+97433123456")).toBe("+974 33123456");
  expect(whatsappUrl("+971501234567", "Hi there")).toBe("https://wa.me/971501234567?text=Hi%20there");
});

describe("receipt book", () => {
  const page = (n: number, more = {}) => ({ page: n, donorName: `Book donor ${stamp}`, phone: "+971501234567", amountPaise: 50000n, donationDate: today, fundId: general, mode: "CASH" as const, ...more });

  it("saves the pages in order, one donor for the same name and mobile, and refuses a page twice", async () => {
    const r = ok(await saveReceiptBook({ bookNo: stamp, rows: [page(12), page(11, { mode: "UPI", bankId: bank, reference: "UTR1" })] }));
    expect(r).toMatchObject({ saved: 2, newDonors: 1, totalPaise: 100000n });
    const rows = await prisma.donation.findMany({ where: { bookNo: stamp }, orderBy: { bookPage: "asc" } });
    expect(rows.map((d) => [d.bookPage, d.bankId, d.isReceiptIssued])).toEqual([[11, bank, true], [12, null, true]]);
    expect(Number(rows[1].receiptNo.split("/").pop())).toBe(Number(rows[0].receiptNo.split("/").pop()) + 1);
    const before = await prisma.donation.count();
    expect(why(await saveReceiptBook({ bookNo: stamp, rows: [page(12), page(13)] }))).toMatch(/page 12/);
    expect(await prisma.donation.count()).toBe(before);
  });

  it("is only for roles that record donations", async () => {
    await as("OPERATOR");
    expect(why(await saveReceiptBook({ bookNo: stamp, rows: [page(20)] }))).toMatch(/permission/);
  });
});

describe("banks", () => {
  it("add up to the fund balances, before and after spending and moving money", async () => {
    const total = async () => {
      const h = await bankHoldings();
      for (const f of await prisma.fund.findMany()) expect([...h.values()].reduce((s, m) => s + (m.get(f.id) ?? 0n), 0n)).toBe(await fundBalance(f.id));
    };
    await total();
    const had = await held(bank, general);
    ok(await createExpense({ category: "RENT", description: "Test rent", amountPaise: 20000n, expenseDate: today, mode: "NEFT", bankId: bank, fundId: general }));
    expect(await held(bank, general)).toBe(had - 20000n);
    const t = ok(await moveMoney({ from: bank, to: other, fundId: general, amountPaise: 10000n, transferDate: today }));
    expect([await held(bank, general), await held(other, general)]).toEqual([had - 30000n, 10000n]);
    await total();
    expect(why(await moveMoney({ from: other, to: CASH_IN_HAND, fundId: general, amountPaise: 10001n, transferDate: today }))).toMatch(/holds/);
    expect((await moveMoney({ from: other, to: other, fundId: general, amountPaise: 1n, transferDate: today })).ok).toBe(false);
    ok(await undoMove({ id: t.id }));
    expect(await held(other, general)).toBe(0n);
  });

  it("match the all-money list of that account", async () => {
    ok(await moveMoney({ from: bank, to: other, fundId: general, amountPaise: 5000n, transferDate: today }));
    const l = await listLedger(await getViewContext(), await readParams(Promise.resolve({ bank, fy: "all" })), { all: true });
    expect(new Set(l.rows.map((r) => r.kind))).toEqual(new Set(["DONATION", "EXPENSE", "TRANSFER"]));
    expect(l.stats.inPaise - l.stats.outPaise).toBe(await held(bank, general));
  });
});

it("shows a role only the kinds of money it may read", async () => {
  await as("COMMITTEE_MEMBER");
  const l = await listLedger(await getViewContext(), await readParams(Promise.resolve({ fy: "all" })), { all: true });
  expect(new Set(l.rows.map((r) => r.kind))).toEqual(new Set(["PAYMENT"]));
});

it("deletes a wrong donation, then its donor, for the super admin only", async () => {
  const d = await prisma.donation.findFirstOrThrow({ where: { bookNo: stamp, bookPage: 12 } });
  const input = { id: d.id, reason: "wrong entry", password: "right" };
  expect(why(await deleteDonation(input))).toMatch(/permission/);
  await as("SUPER_ADMIN");
  expect(why(await deleteDonation({ ...input, password: "wrong" }))).toMatch(/password/);
  const before = await fundBalance(general);
  ok(await deleteDonation(input));
  expect(await fundBalance(general)).toBe(before - d.amountPaise);
  expect(await prisma.donation.count({ where: { id: d.id, deletedAt: { not: null } } })).toBe(1);
  expect(why(await deleteDonor({ ...input, id: d.donorId }))).toMatch(/1 donation/);
});

it("deletes a fund added by mistake, but never one with money entries", async () => {
  const name = `Mistake ${stamp}`;
  const add = () => prisma.fund.create({ data: { name, type: "GENERAL", openingBalancePaise: 1000000n } });
  const f = await add();
  const input = { id: f.id, reason: "entered as a fund by mistake", password: "right" };
  expect(why(await deleteFund(input))).toMatch(/permission/);
  await as("SUPER_ADMIN");
  expect(why(await deleteFund({ ...input, password: "wrong" }))).toMatch(/password/);
  expect(why(await deleteFund({ ...input, id: general }))).toMatch(/money entries/);
  const ctx = await getViewContext();
  expect((await listFunds(ctx)).find((x) => x.id === f.id)?.unused).toBe(true);
  expect((await listFunds(ctx)).find((x) => x.id === general)?.unused).toBe(false);
  ok(await deleteFund(input));
  expect((await listFunds(ctx, { includeInactive: true })).some((x) => x.id === f.id)).toBe(false);
  expect(await prisma.auditLog.count({ where: { entityId: f.id, action: "DELETE" } })).toBe(1);
  ok(await deleteFund({ ...input, id: (await add()).id })); // the name is free again
});

it("numbers the patient and the applicant like their application", async () => {
  await as("SUPER_ADMIN");
  const ctx = await getViewContext();
  const { rows } = await listApplications(ctx, { all: true });
  const numbered = rows.filter((r) => !r.caseNo.startsWith("DRAFT/"));
  for (const r of numbered) expect(r.patient.personCode).toBe(`P-${r.caseNo.split("/").pop()}`);
  const codes = numbered.map((r) => r.patient.personCode);
  expect(new Set(codes).size).toBe(codes.length);
  expect(parsePersonNo("a5")).toEqual({ role: "A", serial: 5 });
  expect(parsePersonNo("MHF/5")).toBeNull();
});
