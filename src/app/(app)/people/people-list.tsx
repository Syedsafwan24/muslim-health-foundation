import { Users, FileText, IndianRupee, Repeat } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { AGE_BAND_LABELS, listPeople, peopleFilters } from "@/lib/db/queries/people";
import { religionBreakdown } from "@/lib/db/queries/religion";
import { masterOptions } from "@/lib/db/queries/admin";
import { readParams, type SearchParams } from "@/lib/params";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { GENDER } from "@/lib/labels";
import { EmptyState, GenderCard, MoneyText, PageHeader, PersonCell, Pill, SheetPanel, StatCard } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { FilterBar, type Filter } from "@/components/app/filter-bar";
import { ExportButton } from "@/components/app/export-button";

/** /patients and /applicants share this view of the one Person registry. */
export async function PeopleList({ as, searchParams }: { as: "patient" | "applicant"; searchParams: SearchParams }) {
  const ctx = await requirePage("people.read");
  const p = await readParams(searchParams);
  const [data, m, religions] = await Promise.all([listPeople(ctx, { as, ...peopleFilters(p) }), masterOptions(), religionBreakdown(ctx, as)]);
  const title = as === "patient" ? "Patients" : "Applicants";
  const s = data.stats;
  const mm = ctx.meetingMode;
  const filters: Filter[] = [
    { name: "q", label: "Search", type: "search", placeholder: mm ? "Number, for example P-05" : "Name, mobile or number (P-05)" },
    ...(mm ? [] : [{ name: "area", label: "Area", type: "select" as const, options: m.areas.map((a) => ({ value: a.id, label: a.name })) }]),
    { name: "gender", label: "Gender", type: "select", options: Object.entries(GENDER).map(([value, label]) => ({ value, label })) },
    { name: "age", label: "Age band", type: "select", options: AGE_BAND_LABELS.map((b) => ({ value: b, label: b })) },
    { name: "aided", label: "Received aid", type: "toggle" },
    { name: "repeat", label: "Repeat (more than one case)", type: "toggle" },
  ];
  const filtered = filters.some((f) => p.str(f.name));
  return (
    <>
      <PageHeader
        title={title}
        meta={<>Everyone who has been {as === "patient" ? "a patient" : "an applicant"} on a case, with lifetime aid received</>}
        actions={can(ctx, "reports.export") && <ExportButton name={as === "patient" ? "patients" : "applicants"} />}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={Users} label={title} value={s.people.toLocaleString("en-IN")} />
        <StatCard icon={FileText} label="Cases" value={s.cases.toLocaleString("en-IN")} rule="info" />
        <StatCard icon={IndianRupee} label="Aid received" value={formatINR(s.paidPaise)} rule="approved" />
        {as === "patient"
          ? <GenderCard male={s.male} female={s.female} />
          : <StatCard icon={Repeat} label="Repeat applicants" value={s.repeat.toLocaleString("en-IN")} rule="pending" />}
      </div>
      {religions && religions.length > 0 && (
        <SheetPanel title="By religion" className="mb-6" bodyClassName="p-0" action={<span className="text-caption text-slate-body">Only the super admin sees this</span>}>
          <table className="w-full text-ui">
            <caption className="sr-only">{title} by religion</caption>
            <thead className="border-b border-rule text-left text-slate-body">
              <tr><th scope="col" className="px-3 py-2 text-label font-medium">Religion</th><th scope="col" className="px-3 py-2 text-right text-label font-medium">{title}</th><th scope="col" className="px-3 py-2 text-right text-label font-medium">Cases</th><th scope="col" className="px-3 py-2 text-right text-label font-medium">Aid received</th></tr>
            </thead>
            <tbody>
              {religions.map((r) => (
                <tr key={r.religion} className="h-[var(--row-h)] border-b border-rule last:border-b-0">
                  <td className="px-3">{r.religion}</td>
                  <td className="px-3 text-right tabular-nums">{r.people.toLocaleString("en-IN")}</td>
                  <td className="px-3 text-right tabular-nums">{r.cases.toLocaleString("en-IN")}</td>
                  <td className="px-3 text-right font-mono"><MoneyText paise={r.paidPaise} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </SheetPanel>
      )}
      <FilterBar filters={filters} />
      <DataTable
        caption={title}
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        columns={[
          { id: "person", header: as === "patient" ? "Patient" : "Applicant", sortKey: "name", hideable: false, phone: "title" as const },
          { id: "gender", header: "Gender", sortKey: "gender", hideable: false, phoneHidden: true },
          { id: "age", header: mm ? "Age band" : "Age", align: "right" as const, sortKey: "age", hideable: false },
          ...(mm ? [] : [{ id: "area", header: "Area", sortKey: "area", hideable: false, phone: "sub" as const }, { id: "mobile", header: "Mobile no.", hideable: false }]),
          { id: "cases", header: "Cases", align: "right" as const, sortKey: "cases", hideable: false },
          { id: "total", header: "Aid received", align: "right" as const, sortKey: "paid", hideable: false, phone: "amount" as const },
          { id: "last", header: "Last case", sortKey: "last", hideable: false, phoneHidden: true },
        ]}
        rows={data.rows.map((r) => ({
          id: r.person.id,
          href: `/people/${r.person.id}`,
          cells: {
            person: (
              <span className="flex items-center gap-2.5">
                {!r.person.isRedacted && (
                  <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-[12px] font-display text-[13px] font-extrabold ${["bg-navy-50 text-navy-700", "bg-approved-bg text-approved", "bg-info-bg text-info", "bg-pending-bg text-pending"][r.person.personCode.charCodeAt(r.person.personCode.length - 1) % 4]}`}>
                    {r.person.displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                  </span>
                )}
                <PersonCell person={r.person} />
                {r.watchFlag && <Pill tone="pending">Watch</Pill>}
              </span>
            ),
            gender: (r.gender && GENDER[r.gender as keyof typeof GENDER]) || "—",
            age: (mm ? r.ageBand : r.age) ?? "—",
            area: r.areaName ?? "—",
            mobile: <span className="font-mono text-mono-sm">{r.mobile ?? "—"}</span>,
            cases: r.cases,
            total: <MoneyText paise={r.totalPaise} />,
            last: r.lastCaseAt ? <time>{fmtDate(r.lastCaseAt)}</time> : "—",
          },
        }))}
        empty={<EmptyState icon={Users}>{filtered ? "Nobody matches these filters." : `No ${title.toLowerCase()} yet. People are added from the application form.`}</EmptyState>}
      />
    </>
  );
}
