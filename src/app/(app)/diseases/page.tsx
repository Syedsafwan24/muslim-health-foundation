import type { Metadata } from "next";
import { Stethoscope, Activity, FileText, IndianRupee, UserRound } from "lucide-react";
import { getViewContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { diseaseRows } from "@/lib/db/queries/analytics";
import { readParams, type SearchParams } from "@/lib/params";
import { formatINR } from "@/lib/money";
import { EmptyState, MoneyText, PageHeader, Pill, SheetPanel, StatCard } from "@/components/app/bits";
import { HBars } from "@/components/app/charts";
import { DataTable } from "@/components/app/data-table";
import { ExportButton } from "@/components/app/export-button";
import { FilterBar } from "@/components/app/filter-bar";

export const metadata: Metadata = { title: "Diseases" };

export default async function DiseasesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getViewContext();
  const p = await readParams(searchParams);
  const { rows, categories, totals } = await diseaseRows(ctx, { q: p.str("q"), categoryId: p.str("category"), chronic: p.flag("chronic"), withCases: !p.flag("all") });
  const all = p.flag("all");
  // Paid per category for the bars panel (rows already carry this FY's totals).
  const byCategory = [...rows.reduce((m, d) => m.set(d.categoryName, (m.get(d.categoryName) ?? 0n) + d.totalPaise), new Map<string, bigint>())]
    .filter(([, paise]) => paise > 0n)
    .sort((a, b) => (b[1] > a[1] ? 1 : -1));
  return (
    <>
      <PageHeader
        title="Diseases"
        meta={<>Patients, cases and amounts by disease for FY {ctx.fy}. Open a disease to see its cases. Categories are managed in Settings → Lists.</>}
        actions={can(ctx, "reports.export") && <ExportButton name="diseases" />}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={Activity} label={all ? "Diseases" : "Diseases with cases"} delta={all ? `${rows.filter((d) => d.cases > 0).length} with cases this FY` : undefined} value={rows.length.toLocaleString("en-IN")} />
        <StatCard icon={FileText} label="Cases (FY)" value={totals.cases.toLocaleString("en-IN")} />
        <StatCard icon={UserRound} label="Patients (FY)" value={totals.patients.toLocaleString("en-IN")} />
        <StatCard icon={IndianRupee} label="Paid (FY)" value={formatINR(totals.paidPaise)} rule="approved" />
      </div>
      {byCategory.length > 0 && (
        <SheetPanel title="Paid by category (FY)" action={<span className="text-caption text-slate-body">{byCategory.length} of {categories.length} categories have payments this FY</span>} className="mb-[22px]">
          <HBars data={byCategory.map(([name, paise]) => ({ name, amount: Number(paise / 100n) }))} label="Bar chart of amount paid by disease category this fiscal year" />
        </SheetPanel>
      )}
      <FilterBar
        filters={[
          { name: "q", label: "Search", type: "search", placeholder: "Disease name" },
          { name: "category", label: "Category", type: "select", options: categories.map((c) => ({ value: c.id, label: c.name })) },
          { name: "all", label: "Also show diseases with no cases", type: "toggle" },
          { name: "chronic", label: "Chronic only", type: "toggle" },
        ]}
      />
      <DataTable
        caption="Diseases"
        total={rows.length}
        pageSize={Math.max(rows.length, 1)}
        columns={[
          { id: "name", header: "Disease", sortable: true, hideable: false, phone: "title" },
          { id: "category", header: "Category", sortable: true, hideable: false, phone: "sub" },
          { id: "patients", header: "Patients (FY)", align: "right", sortable: true, hideable: false, phoneHidden: true },
          { id: "cases", header: "Cases (FY)", align: "right", sortable: true, hideable: false },
          { id: "paid", header: "Total paid (FY)", align: "right", sortable: true, hideable: false, phone: "amount" },
          { id: "average", header: "Average per case", align: "right", sortable: true, hideable: false, phoneHidden: true },
        ]}
        // Most paid first, so diseases with no cases this year sink to the bottom.
        rows={[...rows].sort((x, y) => (y.totalPaise > x.totalPaise ? 1 : y.totalPaise < x.totalPaise ? -1 : x.name.localeCompare(y.name))).map((d) => ({
          id: d.id,
          href: `/diseases/${d.id}`,
          tone: d.cases ? undefined : "muted",
          sort: { name: d.name, category: d.categoryName, patients: d.patients, cases: d.cases, paid: Number(d.totalPaise), average: Number(d.averagePaise) },
          cells: {
            name: <span className="flex items-center gap-2 font-medium">{d.name}{d.isChronic && <Pill tone="info">Chronic</Pill>}</span>,
            category: d.categoryName,
            patients: d.patients,
            cases: d.cases,
            paid: <MoneyText paise={d.totalPaise || null} />,
            average: <MoneyText paise={d.cases ? (d.averagePaise / 100n) * 100n : null} />,
          },
        }))}
        empty={<EmptyState icon={Stethoscope}>{all ? "No diseases match these filters." : "No disease has a case this FY yet. Turn on “Also show diseases with no cases” to see the full list."}</EmptyState>}
      />
    </>
  );
}
