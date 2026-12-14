import type { Metadata } from "next";
import { ArrowDownLeft, ArrowUpRight, Banknote, HeartPulse, Receipt } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { bankFilterOptions } from "@/lib/db/queries/banks";
import { listFiscalYears } from "@/lib/db/queries/fiscal-years";
import { activeFunds } from "@/lib/db/queries/funds";
import { listLedger, MONEY_KIND } from "@/lib/db/queries/ledger";
import { readParams, type SearchParams } from "@/lib/params";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { options, PAYMENT_MODE } from "@/lib/labels";
import { EmptyState, MoneyText, PageHeader, Pill, PillTabs, StatCard, TwoLines } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { ExportButton } from "@/components/app/export-button";
import { FilterBar } from "@/components/app/filter-bar";
import { PAYMENT_TABS } from "./tabs";

export const metadata: Metadata = { title: "Payments" };

const TONE = { DONATION: "approved", PAYMENT: "info", EXPENSE: "pending", TRANSFER: "slate" } as const;

export default async function AllMoneyPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePage("payments.read");
  const p = await readParams(searchParams);
  const [data, funds, banks, years] = await Promise.all([listLedger(ctx, p, { page: p.page() }), activeFunds("donation"), bankFilterOptions(), listFiscalYears()]);
  const s = data.stats;
  const seesAll = can(ctx, "donations.read") && can(ctx, "expenses.read");
  const kinds = options(MONEY_KIND).filter((o) => o.value === "PAYMENT" || (o.value === "DONATION" && can(ctx, "donations.read")) || (o.value === "EXPENSE" && can(ctx, "expenses.read")));
  return (
    <>
      <PageHeader
        title="Payments"
        meta={seesAll ? "All money in and out" : "Every cheque and transfer paid out"}
        actions={can(ctx, "reports.export") && <ExportButton name="ledger" />}
      />
      <PillTabs label="Payments" active="/payments" tabs={PAYMENT_TABS} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={ArrowDownLeft} label="Money in" value={formatINR(s.inPaise)} rule="approved" />
        <StatCard icon={ArrowUpRight} label="Money out" value={formatINR(s.outPaise)} rule="rejected" />
        <StatCard icon={HeartPulse} label="Paid to patients" value={formatINR(s.patientsPaise)} rule="info" />
        <StatCard icon={Receipt} label="Expenses" value={formatINR(s.expensesPaise)} rule="pending" />
      </div>
      <FilterBar
        filters={[
          { name: "q", label: "Search", type: "search", placeholder: "Receipt, voucher, cheque no. or donor" },
          { name: "type", label: "Type", type: "select", options: kinds },
          { name: "bank", label: "Bank", type: "select", options: banks },
          { name: "fund", label: "Fund", type: "select", options: funds.map((f) => ({ value: f.id, label: f.name })) },
          { name: "mode", label: "Mode", type: "select", options: options(PAYMENT_MODE) },
          { name: "fy", label: "Year", type: "select", options: [...years.map((y) => ({ value: y.code, label: y.code })), { value: "all", label: "All years" }], fallback: ctx.fy },
          { name: "from", label: "From", type: "date" },
          { name: "to", label: "To", type: "date" },
        ]}
      />
      <DataTable
        caption="All money in and out"
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        columns={[
          { id: "date", header: "Date", sortKey: "date", hideable: false, phone: "sub" },
          { id: "kind", header: "Type", sortKey: "kind", hideable: false, phone: "badge" },
          { id: "number", header: "Number", sortKey: "number", hideable: false, phone: "sub" },
          { id: "name", header: "From or to", sortKey: "name", hideable: false, phone: "title" },
          { id: "fund", header: "Fund", sortKey: "fund", hideable: false, phone: "sub" },
          { id: "bank", header: "Bank and mode", sortKey: "bank", hideable: false, phone: "sub" },
          { id: "in", header: "Money in", align: "right", sortKey: "in", hideable: false, phoneOptional: true },
          { id: "out", header: "Money out", align: "right", sortKey: "out", hideable: false, phoneOptional: true },
        ]}
        rows={data.rows.map((r) => ({
          id: `${r.kind}-${r.id}`,
          href: r.href,
          cells: {
            date: <time>{fmtDate(r.date)}</time>,
            kind: <Pill tone={TONE[r.kind]}>{MONEY_KIND[r.kind]}</Pill>,
            number: r.number ? <span className={`whitespace-nowrap text-[14px] font-semibold tracking-[0.01em] tabular-nums ${r.href ? "text-info underline underline-offset-2" : ""}`}>{r.number}</span> : "—",
            name: <TwoLines top={r.name === "Hidden" ? <span className="text-redacted">Hidden</span> : r.name} under={r.detail} />,
            fund: r.fundName,
            bank: <TwoLines top={r.bank} under={r.mode !== r.bank && r.mode} />,
            in: r.inPaise == null ? null : <MoneyText paise={r.inPaise} className="text-approved" />,
            out: r.outPaise == null ? null : <MoneyText paise={r.outPaise} />,
          },
        }))}
        footer={<>In {formatINR(s.inPaise)} · Out {formatINR(s.outPaise)} · Difference {formatINR(s.inPaise - s.outPaise)}. Cancelled and bounced entries are not counted.</>}
        empty={<EmptyState icon={Banknote}>No money in or out matches. Clear a filter, or choose All years.</EmptyState>}
      />
    </>
  );
}
