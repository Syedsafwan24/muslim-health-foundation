import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, HandCoins, Coins, Landmark, Printer, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { donationFilters, donorOptions, listDonations } from "@/lib/db/queries/donations";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { readParams, type SearchParams } from "@/lib/params";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { AMOUNT_BANDS, bookRef, options, PAYMENT_MODE } from "@/lib/labels";
import { EmptyState, MoneyText, PageHeader, Pill, StatCard, TwoLines } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { DeleteButton } from "@/components/app/delete-button";
import { ExportButton } from "@/components/app/export-button";
import { FilterBar } from "@/components/app/filter-bar";
import { DonationDialog } from "./donation-forms";
import { DonationTabs } from "./tabs";

export const metadata: Metadata = { title: "Donations" };

export default async function DonationsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePage("donations.read");
  const p = await readParams(searchParams);
  const canWrite = can(ctx, "donations.write");
  const canDelete = can(ctx, "records.delete");
  const [data, funds, donors, m] = await Promise.all([
    listDonations(ctx, { ...donationFilters(p, ctx), page: p.page() }),
    activeFunds("donation"),
    canWrite ? donorOptions(ctx) : Promise.resolve([]),
    canWrite ? masterOptions() : Promise.resolve(null),
  ]);
  const s = data.stats;
  return (
    <>
      <PageHeader
        title="Donations"
        meta={<>Money in, FY {p.fy() ?? ctx.fy}</>}
        actions={<>
          {can(ctx, "reports.export") && <ExportButton name="donations" />}
          {canWrite && <Button asChild variant="outline"><Link href="/donations/book"><BookOpen aria-hidden /> Enter receipt book</Link></Button>}
          {canWrite && m && <DonationDialog donors={donors} funds={funds.map((f) => ({ id: f.id, name: f.name }))} banks={m.banks} />}
        </>}
      />
      <DonationTabs active="entries" showFunds={can(ctx, "funds.read")} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={HandCoins} label="Received" value={formatINR(s.receivedPaise)} delta={`${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "entry" : "entries"}, excluding cancelled`} rule="approved" />
        <StatCard icon={Coins} label="Zakat" value={formatINR(s.zakatPaise)} rule="zakat" />
        <StatCard icon={Landmark} label="General and other funds" value={formatINR(s.otherPaise)} rule="info" />
        <StatCard icon={Receipt} label="Receipts not yet issued" value={s.receiptsPending.toLocaleString("en-IN")} rule="pending" />
      </div>
      <FilterBar
        filters={[
          { name: "q", label: "Search", type: "search", placeholder: "Receipt no., donor, book or page no." },
          ...(funds.length > 1 ? [{ name: "fund", label: "Fund", type: "select" as const, options: funds.map((f) => ({ value: f.id, label: f.name })) }] : []),
          { name: "mode", label: "Mode", type: "select", options: options(PAYMENT_MODE) },
          { name: "amount", label: "Amount", type: "select", options: Object.entries(AMOUNT_BANDS).map(([value, b]) => ({ value, label: b.label })) },
          { name: "from", label: "From", type: "date" },
          { name: "to", label: "To", type: "date" },
        ]}
      />
      <DataTable
        caption="Donations"
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        columns={[
          { id: "receipt", header: "Receipt no", sortKey: "receipt", hideable: false, phone: "sub" as const },
          { id: "date", header: "Date", sortKey: "date", hideable: false, phone: "sub" as const },
          { id: "donor", header: "Donor", sortKey: "donor", hideable: false, phone: "title" as const },
          ...(funds.length > 1 ? [{ id: "fund", header: "Fund", sortKey: "fund", hideable: false, phone: "badge" as const }] : []),
          { id: "mode", header: "Mode", sortKey: "mode", hideable: false, phone: "sub" as const },
          { id: "amount", header: "Amount", align: "right" as const, sortKey: "amount", hideable: false, phone: "amount" as const },
          { id: "issued", header: "Receipt", hideable: false, className: "w-px whitespace-nowrap", phoneOptional: true },
        ]}
        rows={data.rows.map((d) => ({
          id: d.id,
          href: `/donations/${d.id}`,
          tone: d.cancelled ? "muted" : undefined,
          cells: {
            receipt: <span className="whitespace-nowrap"><span className="text-[14px] font-semibold tracking-[0.01em] tabular-nums text-rejected underline underline-offset-2">{d.receiptNo}</span>{d.cancelled && <Pill tone="rejected" className="ml-2">Cancelled</Pill>}{bookRef(d) && <span className="block text-caption text-slate-body">{bookRef(d)}</span>}</span>,
            date: <time>{fmtDate(d.donationDate)}</time>,
            donor: d.donorName,
            fund: <Pill tone={/zakat/i.test(d.fundName) ? "pending" : /general/i.test(d.fundName) ? "info" : "redacted"}>{d.fundName}</Pill>,
            mode: <TwoLines top={PAYMENT_MODE[d.mode]} under={d.chequeNo ?? d.referenceNo} />,
            amount: <MoneyText paise={d.amountPaise} className={d.cancelled ? "line-through" : undefined} />,
            issued: d.cancelled && !canDelete ? null : (
              <span className="inline-flex flex-wrap items-center justify-end gap-2 md:flex-nowrap">
                {!d.cancelled && !d.isReceiptIssued && <Pill tone="pending">Not issued</Pill>}
                {!d.cancelled && <Button asChild variant="outline" size="sm" className="h-11"><a href={`/api/export/receipt?id=${d.id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Print</a></Button>}
                {canDelete && <DeleteButton kind="donation" id={d.id} name={`donation ${d.receiptNo}`} small />}
              </span>
            ),
          },
        }))}
        footer={<>{data.total.toLocaleString("en-IN")} entries · {formatINR(data.totalPaise)} received (excluding cancelled)</>}
        empty={<EmptyState icon={HandCoins}>No donations recorded for this period. Record the first donation.</EmptyState>}
      />
    </>
  );
}
