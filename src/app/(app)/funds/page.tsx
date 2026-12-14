import { formatINR } from "@/lib/money";
import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { listFunds } from "@/lib/db/queries/funds";
import { Field, FundBar, MoneyText, PageHeader, Pill, SheetPanel } from "@/components/app/bits";
import { DeleteButton } from "@/components/app/delete-button";
import { FundDialog } from "./fund-dialog";

export const metadata: Metadata = { title: "Funds" };

export default async function FundsPage() {
  const ctx = await requirePage("funds.read");
  const funds = await listFunds(ctx, { includeInactive: true });
  const active = funds.filter((f) => f.isActive);
  return (
    <>
      <PageHeader
        title="Funds"
        meta={<>Balance = opening + donations − payments − expenses, computed live. FY {ctx.fy}.</>}
        actions={can(ctx, "funds.write") && <FundDialog />}
      />
      {active.length === 1 && (
        <p className="mb-4 max-w-[68ch] rounded-control bg-info-bg px-4 py-3 text-ui text-navy-900">
          Only one fund is active, so every donation and payment is booked to {active[0].name} automatically and no fund selector is shown anywhere else.
        </p>
      )}
      <div className="space-y-[22px]">
        {funds.map((f) => (
          <SheetPanel
            key={f.id}
            rule={f.type === "ZAKAT" ? "zakat" : f.type === "INTEREST" ? "redacted" : f.isActive ? "info" : "none"}
            title={<span className="flex flex-wrap items-center gap-2">{f.name}{!f.isActive && <Pill tone="slate">Inactive</Pill>}{f.isRestricted && <Pill tone="info">Restricted</Pill>}{!f.allowsExpenses && <Pill tone="slate">No expenses</Pill>}</span>}
            action={
              <span className="flex flex-wrap gap-2">
                {can(ctx, "funds.write") && <FundDialog initial={{ id: f.id, name: f.name, type: f.type, isRestricted: f.isRestricted, allowsExpenses: f.allowsExpenses, isActive: f.isActive, openingBalancePaise: f.openingPaise, password: "" }} />}
                {f.unused && can(ctx, "records.delete") && !ctx.meetingMode && <DeleteButton small kind="fund" id={f.id} name={`fund ${f.name}`} />}
              </span>
            }
          >
            <FundBar name="Balance" type={f.type} balancePaise={f.balancePaise} committedPct={f.committedPct} low={f.low} />
            {/* The figures that make up the balance, all years: opening + received − paid − expenses. */}
            <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-paper pt-4 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Opening balance"><MoneyText paise={f.openingPaise} /></Field>
              <Field label="+ Donations received"><MoneyText paise={f.allInPaise} /></Field>
              <Field label="− Paid to patients"><MoneyText paise={f.allOutPaise} /></Field>
              <Field label="− Expenses"><MoneyText paise={f.allExpensePaise} /></Field>
              <Field label="Approved, not yet paid"><MoneyText paise={f.committedPaise} /></Field>
            </dl>
            <p className="mt-3 text-caption text-slate-body">All years. This year ({ctx.fy}): {formatINR(f.fyInflowPaise)} received, {formatINR(f.fyOutflowPaise)} paid to patients.</p>
            {f.low && <p className="mt-3 text-ui text-rejected">The balance is below 10% of this year&apos;s inflow.</p>}
          </SheetPanel>
        ))}
      </div>
    </>
  );
}
