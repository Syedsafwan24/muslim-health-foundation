"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { action, UserError } from "@/lib/action";
import type { Tx } from "@/lib/db";
import { diff } from "@/lib/audit";
import { formatINR } from "@/lib/money";
import { fromDateInput } from "@/lib/fy";
import { fiscalYearFor, nextDonorCode, nextReceiptNo } from "@/lib/numbering";
import { donationSchema, donorSchema, id, reasonSchema, receiptBookSchema } from "@/lib/validators";
import { assertNotOverdrawn, lockFund } from "@/lib/db/writes";

export const saveDonor = action("donations.write", donorSchema, async ({ id, ...data }, { tx, audit }) => {
  if (id) {
    const before = await tx.donor.findFirst({ where: { id } });
    if (!before) throw new UserError("That donor no longer exists.");
    await tx.donor.update({ where: { id }, data });
    const d = diff(before as unknown as Record<string, unknown>, data);
    await audit({ action: "UPDATE", entity: "Donor", entityId: id, summary: `Updated donor ${before.donorCode}`, after: { fields: Object.keys(d.after) } });
    revalidatePath(`/donations/donors/${id}`);
    return { id, donorCode: before.donorCode };
  }
  const donorCode = await nextDonorCode(tx);
  const d = await tx.donor.create({ data: { ...data, donorCode } });
  await audit({ action: "CREATE", entity: "Donor", entityId: d.id, summary: `Registered donor ${donorCode}` });
  revalidatePath("/donations/donors");
  return { id: d.id, donorCode };
});

async function resolveFund(tx: Tx, fundId: string | null) {
  const funds = await tx.fund.findMany({ where: { isActive: true } });
  const fund = fundId ? funds.find((f) => f.id === fundId) : funds.length === 1 ? funds[0] : null;
  if (!fund) throw new UserError(funds.length ? "Choose the fund this donation is for." : "There is no active fund. Set one up in Settings.");
  return fund;
}

async function resolveEarmark(tx: Tx, caseNo: string | null) {
  if (!caseNo) return null;
  const a = await tx.application.findFirst({ where: { caseNo: caseNo.trim().toUpperCase() }, select: { id: true } });
  if (!a) throw new UserError(`No case ${caseNo} was found to earmark this donation for.`);
  return a.id;
}

export const saveDonation = action("donations.write", donationSchema, async (input, { ctx, tx, audit }) => {
  const fund = await resolveFund(tx, input.fundId);
  const data = {
    donorId: input.donorId,
    fundId: fund.id,
    amountPaise: input.amountPaise,
    donationDate: fromDateInput(input.donationDate),
    mode: input.mode,
    bankId: input.mode === "CASH" ? null : input.bankId,
    referenceNo: input.referenceNo,
    chequeNo: input.chequeNo,
    purposeNote: input.purposeNote,
    earmarkApplicationId: await resolveEarmark(tx, input.earmarkCaseNo),
  };
  if (input.id) {
    const before = await tx.donation.findFirst({ where: { id: input.id } });
    if (!before) throw new UserError("That donation no longer exists.");
    if (before.cancelledAt) throw new UserError(`Receipt ${before.receiptNo} is cancelled and cannot be edited.`);
    if (before.isReceiptIssued) throw new UserError(`Receipt ${before.receiptNo} has been issued. Cancel it and record the donation again.`);
    // Both the year it was in and the year it moves to must be open.
    await fiscalYearFor(tx, before.donationDate);
    await fiscalYearFor(tx, data.donationDate);
    await lockFund(tx, before.fundId);
    await tx.donation.update({ where: { id: input.id }, data });
    await assertNotOverdrawn(tx, before.fundId);
    const d = diff(before as unknown as Record<string, unknown>, data);
    await audit({ action: "UPDATE", entity: "Donation", entityId: input.id, summary: `Updated donation ${before.receiptNo}`, before: d.before, after: d.after });
    revalidatePath("/donations");
    return { id: input.id, receiptNo: before.receiptNo };
  }
  const receiptNo = await nextReceiptNo(tx, await fiscalYearFor(tx, data.donationDate));
  const d = await tx.donation.create({ data: { ...data, receiptNo, createdById: ctx.userId } });
  await audit({ action: "CREATE", entity: "Donation", entityId: d.id, summary: `Recorded donation ${receiptNo} of ${formatINR(input.amountPaise)} to ${fund.name}` });
  revalidatePath("/donations");
  return { id: d.id, receiptNo };
});

/**
 * Pages of a printed receipt book, all saved or none. The donor already holds the paper receipt, so
 * each donation is recorded as issued: a mistake is cancelled and that page entered again.
 */
export const saveReceiptBook = action("donations.write", receiptBookSchema, async ({ bookNo, rows }, { ctx, tx, audit }) => {
  // One save per book at a time, so two clerks cannot both enter the same page.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`receipt-book:${bookNo ?? ""}`}))`;
  const taken = await tx.donation.findMany({
    where: { bookNo, bookPage: { in: rows.map((r) => r.page) }, cancelledAt: null }, select: { bookPage: true }, orderBy: { bookPage: "asc" },
  });
  if (taken.length) throw new UserError(`Already entered${bookNo ? ` in book ${bookNo}` : ""}: page ${taken.map((t) => t.bookPage).join(", ")}. Nothing was saved. Reload this page to see them.`);

  const known = [...new Set(rows.flatMap((r) => r.donorId ?? []))];
  if ((await tx.donor.count({ where: { id: { in: known } } })) !== known.length) throw new UserError("One of the donors no longer exists. Reload this page and choose the donor again.");
  const funds = new Map<string, string>();
  for (const f of new Set(rows.map((r) => r.fundId))) funds.set(f, (await resolveFund(tx, f)).name);
  const years = new Map<string, string>();
  for (const r of rows) {
    if (years.has(r.donationDate)) continue;
    try {
      years.set(r.donationDate, await fiscalYearFor(tx, fromDateInput(r.donationDate)));
    } catch (e) {
      throw e instanceof UserError ? new UserError(`Page ${r.page}: ${e.message}`) : e;
    }
  }

  // New donors first: the same name and mobile on several pages is one donor.
  const keyOf = (r: (typeof rows)[number]) => `${r.donorName?.toLowerCase().replace(/\s+/g, " ")}|${r.phone ?? ""}`;
  const created = new Map<string, string>();
  for (const r of rows) {
    if (r.donorId || created.has(keyOf(r))) continue;
    const donorCode = await nextDonorCode(tx);
    const d = await tx.donor.create({ data: { name: r.donorName!, phone: r.phone, donorCode } });
    await audit({ action: "CREATE", entity: "Donor", entityId: d.id, summary: `Registered donor ${donorCode}` });
    created.set(keyOf(r), d.id);
  }

  for (const r of [...rows].sort((x, y) => x.page - y.page)) {
    const receiptNo = await nextReceiptNo(tx, years.get(r.donationDate)!);
    const cheque = r.mode === "CHEQUE" || r.mode === "DD";
    const d = await tx.donation.create({
      data: {
        receiptNo, donorId: r.donorId ?? created.get(keyOf(r))!, fundId: r.fundId, amountPaise: r.amountPaise, donationDate: fromDateInput(r.donationDate),
        mode: r.mode, chequeNo: cheque ? r.reference : null, referenceNo: cheque || r.mode === "CASH" ? null : r.reference,
        bankId: r.mode === "CASH" ? null : r.bankId, bookNo, bookPage: r.page, isReceiptIssued: true, createdById: ctx.userId,
      },
    });
    await audit({ action: "CREATE", entity: "Donation", entityId: d.id, summary: `Recorded donation ${receiptNo} of ${formatINR(r.amountPaise)} to ${funds.get(r.fundId)} from receipt ${bookNo ? `book ${bookNo}, ` : ""}page ${r.page}` });
  }
  revalidatePath("/donations");
  return { saved: rows.length, newDonors: created.size, totalPaise: rows.reduce((s, r) => s + r.amountPaise, 0n) };
});

/** The receipt number is voided, never reassigned. */
export const cancelDonation = action("donations.write", reasonSchema, async ({ id, reason }, { tx, audit }) => {
  const d = await tx.donation.findFirst({ where: { id } });
  if (!d) throw new UserError("That donation no longer exists.");
  if (d.cancelledAt) throw new UserError(`Receipt ${d.receiptNo} is already cancelled.`);
  await lockFund(tx, d.fundId);
  await tx.donation.update({ where: { id }, data: { cancelledAt: new Date(), cancelReason: reason } });
  await assertNotOverdrawn(tx, d.fundId);
  await audit({ action: "DELETE", entity: "Donation", entityId: id, summary: `Cancelled receipt ${d.receiptNo}`, reason });
  revalidatePath("/donations");
  return { id };
});

export const issueReceipt = action("donations.write", z.object({ id }), async ({ id }, { tx, audit }) => {
  const d = await tx.donation.findFirst({ where: { id } });
  if (!d) throw new UserError("That donation no longer exists.");
  if (d.cancelledAt) throw new UserError(`Receipt ${d.receiptNo} is cancelled.`);
  await tx.donation.update({ where: { id }, data: { isReceiptIssued: true } });
  await audit({ action: "UPDATE", entity: "Donation", entityId: id, summary: `Issued receipt ${d.receiptNo}` });
  revalidatePath("/donations");
  return { receiptNo: d.receiptNo };
});
