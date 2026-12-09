import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus, Check, Clock, FileText, FilePen, IndianRupee } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { listApplications } from "@/lib/db/queries/applications";
import { applicationFilters } from "@/lib/filters/applications";
import { masterOptions } from "@/lib/db/queries/admin";
import { readParams, type SearchParams } from "@/lib/params";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { AMOUNT_BANDS, GENDER, count, options } from "@/lib/labels";
import { RowActions } from "./row-actions";
import { AliasChip, EmptyState, MoneyText, PageHeader, Pill, StatCard, StatusBadge } from "@/components/app/bits";
import { ExportButton } from "@/components/app/export-button";
import { CaseNo } from "@/components/app/inputs";
import { DataTable } from "@/components/app/data-table";
import { FilterBar } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePage("applications.read");
  const p = await readParams(searchParams);
  const filters = applicationFilters(p, ctx);
  const [data, m] = await Promise.all([
    listApplications(ctx, filters),
    masterOptions(),
  ]);
  const filtered = ["q", "status", "hospital", "disease", "category", "gender", "amount", "from", "to"].some((k) => p.str(k));
  const canCreate = can(ctx, "applications.write") && !ctx.meetingMode;
  // A Delete button on each row: drafts for anyone who enters cases, recorded cases for the super admin.
  const canDeleteCase = can(ctx, "records.delete") && !ctx.meetingMode;
  const canDelete = canCreate || canDeleteCase;

  return (
    <>
      <PageHeader
        title="Applications"
        meta={<>FY {filters.fy ?? "all years"}</>}
        actions={<>
          {can(ctx, "reports.export") && <ExportButton name="applications" />}
          {canCreate && (
            <Button asChild>
              <Link href="/applications/new"><Plus aria-hidden /> New application</Link>
            </Button>
          )}
        </>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={FileText} label={`${data.total === 1 ? "Case" : "Cases"} · ${count(data.totals.patients, "patient")}`} value={data.total.toLocaleString("en-IN")} />
        <StatCard icon={Check} label="Approved" value={formatINR(data.totals.approved)} rule="info" />
        <StatCard icon={IndianRupee} label="Paid" value={formatINR(data.totals.paid)} rule="approved" />
        <StatCard icon={Clock} label="Approved, not paid yet" value={data.totals.notPaidYet.toLocaleString("en-IN")} rule="pending" />
      </div>
      {canCreate && data.totals.drafts > 0 && p.str("status") !== "DRAFT" && (
        <div role="status" className="mb-[22px] flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sheet bg-redacted-bg px-5 py-3 text-ui text-navy-900">
          <FilePen aria-hidden className="size-5 text-redacted" />
          <span className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] sm:basis-0"><strong>{count(data.totals.drafts, "entry", "entries")}</strong> {data.totals.drafts === 1 ? "is" : "are"} not finished yet. Finish or delete {data.totals.drafts === 1 ? "it" : "them"}.</span>
          <Button asChild variant="outline" size="sm"><Link href="/applications?status=DRAFT">Show unfinished entries</Link></Button>
        </div>
      )}
      <FilterBar
        filters={[
          { name: "q", label: "Search", type: "search", placeholder: ctx.meetingMode ? "Case number or person code" : "Case number, name, mobile or person code" },
          { name: "status", label: "Status", type: "select", options: [{ value: "DRAFT", label: "Draft" }, { value: "COMMITTEE_REVIEW", label: "Pending decision" }, { value: "APPROVED,PARTIALLY_APPROVED,PAYMENT_PENDING", label: "Not paid yet" }, { value: "PAID,CLOSED", label: "Paid" }, { value: "REJECTED", label: "Rejected" }] },
          { name: "hospital", label: "Hospital", type: "select", options: m.hospitals.map((h) => ({ value: h.id, label: h.label })) },
          { name: "disease", label: "Major problem", type: "select", options: m.categories.flatMap((c) => c.diseases.map((d) => ({ value: d.id, label: `${d.name} (${c.name})` }))) },
          { name: "category", label: "Category", type: "select", options: m.categories.map((c) => ({ value: c.id, label: c.name })) },
          { name: "gender", label: "Gender", type: "select", options: options(GENDER) },
          { name: "amount", label: "Approved amount", type: "select", options: Object.entries(AMOUNT_BANDS).map(([value, b]) => ({ value, label: b.label })) },
          { name: "from", label: "From", type: "date" },
          { name: "to", label: "To", type: "date" },
        ]}
      />
      <DataTable
        caption="Applications"
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        columns={[
          { id: "caseNo", header: "Case no", sortKey: "caseNo", hideable: false, phone: "sub" },
          { id: "date", header: "Date", sortKey: "date", hideable: false, phone: "sub" },
          { id: "patient", header: "Patient", sortKey: "patient", hideable: false, phone: "title" },
          { id: "disease", header: "Major problem", sortKey: "disease", hideable: false, phone: "sub" },
          { id: "hospital", header: "Hospital", sortKey: "hospital", hideable: false, phone: "sub" },
          { id: "approved", header: "Approved", align: "right", sortKey: "approved", hideable: false, phone: "amount" },
          { id: "paid", header: "Paid", align: "right", hideable: false, phoneHidden: true },
          { id: "status", header: "Status", sortKey: "status", hideable: false, phone: "badge" },
          ...(canDelete ? [{ id: "actions", header: "Actions", hideable: false, className: "w-px whitespace-nowrap", phoneOptional: true }] : []),
        ]}
        rows={data.rows.map((a) => ({
          id: a.id,
          href: `/applications/${a.id}`,
          cells: {
            caseNo: <span className="whitespace-nowrap"><CaseNo value={a.caseNo} /></span>,
            date: <time>{fmtDate(a.applicationDate)}</time>,
            patient: a.patient.isRedacted ? (
              <AliasChip code={a.patient.personCode} />
            ) : (
              <span className="flex flex-col">
                <span className="flex items-center gap-2 font-semibold text-navy-900">
                  {a.patient.displayName}
                  {a.watchFlag && <Pill tone="pending">Watch</Pill>}
                </span>
                <span className="text-caption font-normal text-slate-body">{[a.gender && GENDER[a.gender], a.age != null && `${a.age} yrs`].filter(Boolean).join(" · ")}</span>
              </span>
            ),
            disease: a.diseaseName ?? "—",
            hospital: a.hospitalName ?? "—",
            approved: <MoneyText paise={a.approvedPaise} />,
            paid: <MoneyText paise={a.paidPaise || null} />,
            status: (
              <span className="flex flex-wrap items-center gap-1">
                <StatusBadge status={a.status} />
              </span>
            ),
            ...((a.status === "DRAFT" ? canCreate : canDeleteCase) ? { actions: <RowActions id={a.id} caseNo={a.caseNo} draft={a.status === "DRAFT"} /> } : {}),
          },
        }))}
        footer={<>{count(data.total, "case")} · {formatINR(data.totals.approved)} approved · {formatINR(data.totals.paid)} paid</>}
        empty={
          <EmptyState icon={ClipboardList} action={canCreate && !filtered ? <Button asChild><Link href="/applications/new">New application</Link></Button> : undefined}>
            {filtered ? "No cases match these filters. Clear a filter to see more." : "No cases yet this year. Record the first application."}
          </EmptyState>
        }
      />
    </>
  );
}
