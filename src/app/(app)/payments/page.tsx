import type { Metadata } from "next";
import { Banknote, AlertTriangle, Clock, IndianRupee, List } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { listPayments, paymentFilters } from "@/lib/db/queries/payments";
import { masterOptions } from "@/lib/db/queries/admin";
import { readParams, type SearchParams } from "@/lib/params";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { AMOUNT_BANDS, options, PAYMENT_MODE, PAYMENT_STATUS, TOWARDS } from "@/lib/labels";
import { EmptyState, MoneyText, PageHeader, PaymentStatusBadge, Pill, StatCard } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { ExportButton } from "@/components/app/export-button";
import { FilterBar } from "@/components/app/filter-bar";
import { BulkClear } from "./bulk-clear";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePage("payments.read");
  const p = await readParams(searchParams);
  const [data, m] = await Promise.all([listPayments(ctx, { ...paymentFilters(p, ctx), page: p.page() }), masterOptions()]);
  const canWrite = can(ctx, "payments.write");
  const s = data.stats;

  return (
    <>
      <PageHeader
        title="Payments"
        meta={<>Every cheque and transfer paid out</>}
        actions={can(ctx, "reports.export") && <ExportButton name="payments" />}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={IndianRupee} label="Total paid out" value={formatINR(s.paidPaise)} delta="Not counting cancelled" rule="approved" />
        <StatCard icon={Clock} label="Cheques not yet cleared" value={s.unclearedCount.toLocaleString("en-IN")} delta={formatINR(s.unclearedPaise)} rule="pending" />
        <StatCard icon={List} label="Payments" value={s.count.toLocaleString("en-IN")} rule="info" />
        <StatCard icon={AlertTriangle} label="Bounced or cancelled" value={s.failedCount.toLocaleString("en-IN")} />
      </div>
      <FilterBar
        filters={[
          { name: "q", label: "Search", type: "search", placeholder: "Voucher, cheque no. or case no." },
          { name: "status", label: "Status", type: "select", options: options(PAYMENT_STATUS) },
          { name: "hospital", label: "Hospital", type: "select", options: m.hospitals.map((h) => ({ value: h.id, label: h.label })) },
          { name: "amount", label: "Amount", type: "select", options: Object.entries(AMOUNT_BANDS).map(([value, b]) => ({ value, label: b.label })) },
          { name: "from", label: "From", type: "date" },
          { name: "to", label: "To", type: "date" },
        ]}
      />
      <DataTable
        caption="Payments"
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        columns={[
          { id: "voucher", header: "Voucher", sortKey: "voucher", hideable: false, phone: "sub" },
          { id: "date", header: "Date", sortKey: "date", hideable: false, phone: "sub" },
          { id: "case", header: "Case", sortKey: "case", hideable: false, phone: "sub" },
          { id: "payee", header: "Payee", sortKey: "payee", hideable: false, phone: "title" },
          { id: "mode", header: "Mode", sortKey: "mode", hideable: false, phone: "sub" },
          { id: "ref", header: "Cheque / ref", sortKey: "ref", hideable: false, phone: "sub" },
          { id: "towards", header: "Towards", sortKey: "towards", hideable: false, phoneHidden: true },
          { id: "amount", header: "Amount", align: "right", sortKey: "amount", hideable: false, phone: "amount" },
          { id: "status", header: "Status", sortKey: "status", hideable: false, phone: "badge" },
        ]}
        rows={data.rows.map((r) => ({
          id: r.id,
          href: `/payments/${r.id}`,
          selectable: r.status === "ISSUED" || r.status === "PENDING",
          tone: r.status === "BOUNCED" ? "alert" : r.status === "CANCELLED" || r.reversed ? "muted" : undefined,
          cells: {
            voucher: <span className="whitespace-nowrap text-[14px] font-semibold tracking-[0.01em] tabular-nums text-info underline underline-offset-2">{r.voucherNo}</span>,
            date: <time>{fmtDate(r.paymentDate)}</time>,
            case: <span className="whitespace-nowrap text-[14px] font-semibold tracking-[0.01em] tabular-nums">{r.caseNo}</span>,
            payee: r.hospitalName ?? r.payeeName ?? (ctx.meetingMode ? <span className="text-redacted">Hidden</span> : "—"),
            mode: PAYMENT_MODE[r.mode],
            ref: <span className="text-[14px] font-semibold tracking-[0.01em] tabular-nums [overflow-wrap:anywhere]">{r.chequeNo ?? r.referenceNo ?? "—"}</span>,
            towards: <span className="whitespace-nowrap">{TOWARDS[r.towards]}</span>,
            amount: <MoneyText paise={r.amountPaise} />,
            status: (
              <span className="flex flex-wrap gap-1">
                <PaymentStatusBadge status={r.status} />
                {r.isReversal && <Pill tone="slate">Reversal</Pill>}
                {r.reversed && <Pill tone="rejected">Reversed</Pill>}
              </span>
            ),
          },
        }))}
        footer={<>{data.total.toLocaleString("en-IN")} payments · {formatINR(data.totalPaise)} paid out (excluding cancelled and bounced)</>}
        empty={<EmptyState icon={Banknote}>No payments match. Payments are recorded from an approved case.</EmptyState>}
        bulk={canWrite ? <BulkClear /> : undefined}
      />
    </>
  );
}
