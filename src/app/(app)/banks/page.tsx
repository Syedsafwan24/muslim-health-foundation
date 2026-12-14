import type { Metadata } from "next";
import { ArrowLeftRight, Clock, Landmark, Wallet } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { bankOverview, CASH_IN_HAND } from "@/lib/db/queries/banks";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { EmptyState, MoneyText, PageHeader, StatCard } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { BankDialog, MoveDialog, UndoMove } from "./bank-dialogs";

export const metadata: Metadata = { title: "Banks" };

export default async function BanksPage() {
  const ctx = await requirePage("funds.read");
  const { funds, accounts, transfers } = await bankOverview();
  const canMove = can(ctx, "funds.write");
  const canEdit = can(ctx, "masters.write");
  const canOpen = can(ctx, "payments.read");
  const cash = accounts.find((a) => a.id === CASH_IN_HAND)!;
  const total = accounts.reduce((s, a) => s + a.totalPaise, 0n);
  const uncleared = accounts.reduce((s, a) => ({ count: s.count + a.unclearedCount, paise: s.paise + a.unclearedPaise }), { count: 0, paise: 0n });
  const overdrawn = accounts.filter((a) => Object.values(a.byFund).some((v) => v < 0n));
  return (
    <>
      <PageHeader
        title="Banks"
        meta={<>How much each bank account holds, fund by fund</>}
        actions={<>
          {canMove && <MoveDialog accounts={accounts.map((a) => ({ value: a.id, label: a.branch ? `${a.name}, ${a.branch}` : a.name }))} funds={funds.map((f) => ({ value: f.id, label: f.name }))} />}
          {canEdit && <BankDialog />}
        </>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon={Landmark} label="In the bank accounts" value={formatINR(total - cash.totalPaise)} rule="approved" />
        <StatCard icon={Wallet} label="Cash in hand" value={formatINR(cash.totalPaise)} rule="info" />
        <StatCard icon={Clock} label="Cheques not yet cleared" value={formatINR(uncleared.paise)} delta={`${uncleared.count} ${uncleared.count === 1 ? "cheque" : "cheques"}, already taken off`} rule="pending" />
      </div>
      {overdrawn.length > 0 && (
        <p className="mb-[22px] max-w-[80ch] rounded-control bg-pending-bg px-4 py-3 text-ui text-navy-900">
          {overdrawn.map((a) => a.name).join(" and ")} {overdrawn.length === 1 ? "shows" : "show"} a minus amount: more was paid out than was recorded going in. {canMove ? "Use Move money to bring the opening balance or deposited cash into the right account." : "Ask the accountant to move the opening balance or deposited cash into the right account."}
        </p>
      )}
      <DataTable
        caption="Money held by each bank account, split by fund"
        columns={[
          { id: "bank", header: "Bank", hideable: false, phone: "title" },
          ...funds.map((f) => ({ id: f.id, header: f.name, align: "right" as const, hideable: false })),
          { id: "total", header: "Total", align: "right", hideable: false, phone: "amount" },
          ...(canEdit ? [{ id: "edit", header: "Change", align: "right" as const, hideable: false, phoneOptional: true }] : []),
        ]}
        rows={accounts.map((a) => ({
          id: a.id,
          href: canOpen ? `/payments?bank=${a.id}&fy=all` : undefined,
          cells: {
            bank: (
              <span className="block">
                <span className="block font-bold text-navy-900">{a.name}</span>
                <span className="block text-caption font-normal text-slate-body">
                  {a.id === CASH_IN_HAND ? "Cash, and money with no bank recorded" : [a.branch, a.accountLast4 && `A/c ending ${a.accountLast4}`, !a.isOwnAccount && "Not marked as the trust's account"].filter(Boolean).join(" · ") || "Trust account"}
                </span>
              </span>
            ),
            ...Object.fromEntries(funds.map((f) => [f.id, <MoneyText key={f.id} paise={a.byFund[f.id]} />])),
            total: <MoneyText paise={a.totalPaise} />,
            edit: canEdit && a.id !== CASH_IN_HAND ? <BankDialog initial={{ kind: "bank", id: a.id, name: a.name, branch: a.branch ?? "", accountLast4: a.accountLast4 ?? "", isOwnAccount: a.isOwnAccount }} /> : null,
          },
        }))}
        footer={
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            {funds.map((f) => <span key={f.id}>{f.name}: <MoneyText paise={accounts.reduce((s, a) => s + a.byFund[f.id], 0n)} /></span>)}
            <span>All money: <MoneyText paise={total} /></span>
          </span>
        }
      />
      <h2 className="mt-8 mb-3 font-display text-h3 font-bold text-navy-900">Money moved between accounts</h2>
      <DataTable
        caption="Money moved between accounts"
        columns={[
          { id: "date", header: "Date", hideable: false, phone: "sub" },
          { id: "move", header: "From and to", hideable: false, phone: "title" },
          { id: "fund", header: "Fund", hideable: false, phone: "sub" },
          { id: "note", header: "Note", hideable: false, phone: "sub" },
          { id: "amount", header: "Amount", align: "right", hideable: false, phone: "amount" },
          ...(canMove ? [{ id: "undo", header: "Change", align: "right" as const, hideable: false }] : []),
        ]}
        rows={transfers.map((t) => ({
          id: t.id,
          cells: {
            date: <time>{fmtDate(t.date)}</time>, move: <>{t.from} to {t.to}</>, fund: t.fundName, note: t.note ?? "—",
            amount: <MoneyText paise={t.amountPaise} />, undo: canMove ? <UndoMove id={t.id} what={formatINR(t.amountPaise)} /> : null,
          },
        }))}
        empty={<EmptyState icon={ArrowLeftRight}>Nothing has been moved yet. When cash is paid into a bank, record it with Move money.</EmptyState>}
      />
    </>
  );
}
