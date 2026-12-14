"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { action, UserError } from "@/lib/action";
import { formatINR } from "@/lib/money";
import { fromDateInput } from "@/lib/fy";
import { bankHoldings, bankLabel, CASH_IN_HAND } from "@/lib/db/queries/banks";
import { lockFund } from "@/lib/db/writes";
import { bankTransferSchema, id } from "@/lib/validators";

/** Cash paid into the bank, cash drawn out, or a transfer between two accounts. The fund's own balance does not change. */
export const moveMoney = action("funds.write", bankTransferSchema, async (v, { ctx, tx, audit }) => {
  const fund = await tx.fund.findFirst({ where: { id: v.fundId } });
  if (!fund) throw new UserError("Choose the fund this money belongs to.");
  const bankOf = async (key: string) => {
    if (key === CASH_IN_HAND) return null;
    const b = await tx.bank.findFirst({ where: { id: key } });
    if (!b) throw new UserError("That bank is no longer in the list. Reload this page and choose again.");
    return b;
  };
  const from = await bankOf(v.from), to = await bankOf(v.to);
  await lockFund(tx, fund.id);
  const left = (await bankHoldings(tx)).get(v.from)?.get(fund.id) ?? 0n;
  if (v.amountPaise > left) throw new UserError(`${bankLabel(from)} holds ${formatINR(left)} of the ${fund.name} fund. Reduce the amount.`);
  const t = await tx.bankTransfer.create({
    data: { fromBankId: from?.id ?? null, toBankId: to?.id ?? null, fundId: fund.id, amountPaise: v.amountPaise, transferDate: fromDateInput(v.transferDate), note: v.note, createdById: ctx.userId },
  });
  await audit({ action: "CREATE", entity: "BankTransfer", entityId: t.id, summary: `Moved ${formatINR(v.amountPaise)} of ${fund.name} from ${bankLabel(from)} to ${bankLabel(to)}` });
  revalidatePath("/banks");
  return { id: t.id };
});

/** A move entered by mistake. Refused when the money has since left the account it went to. */
export const undoMove = action("funds.write", z.object({ id }), async ({ id }, { tx, audit }) => {
  const t = await tx.bankTransfer.findFirst({ where: { id }, include: { fund: true, fromBank: true, toBank: true } });
  if (!t) throw new UserError("That entry has already been removed.");
  await lockFund(tx, t.fundId);
  const left = (await bankHoldings(tx)).get(t.toBankId ?? CASH_IN_HAND)?.get(t.fundId) ?? 0n;
  if (left < t.amountPaise) throw new UserError(`${bankLabel(t.toBank)} now holds only ${formatINR(left)} of the ${t.fund.name} fund, so this cannot be undone.`);
  await tx.bankTransfer.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ action: "DELETE", entity: "BankTransfer", entityId: id, summary: `Undid the move of ${formatINR(t.amountPaise)} of ${t.fund.name} from ${bankLabel(t.fromBank)} to ${bankLabel(t.toBank)}` });
  revalidatePath("/banks");
  return { id };
});
