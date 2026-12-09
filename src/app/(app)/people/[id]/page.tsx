import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, EyeOff, FileText, IndianRupee } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getPerson } from "@/lib/db/queries/people";
import { masterOptions } from "@/lib/db/queries/admin";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { count, GENDER, ID_TYPE, maritalLabel, spouseLabel } from "@/lib/labels";
import { AliasChip, Field, MoneyText, PageHeader, Pill, SheetPanel, StatCard, StatusBadge, Tel } from "@/components/app/bits";
import { PersonTools } from "./person-tools";
import { DeleteButton } from "@/components/app/delete-button";

export const metadata: Metadata = { title: "Person" };

type Case = NonNullable<Awaited<ReturnType<typeof getPerson>>>["asPatient"][number];

function CaseTable({ rows, empty }: { rows: Case[]; empty: string }) {
  if (!rows.length) return <p className="px-5 py-6 text-ui text-slate-body">{empty}</p>;
  return (
    <div className="relative overflow-x-auto">
      <table className="table-soft w-full text-ui">
        <thead className="text-left text-slate-body">
          <tr>{["Case no", "Date", "Disease", "Hospital", "Approved", "Paid", "Status"].map((h) => <th key={h} scope="col" className={`px-3 py-3 text-caption font-semibold whitespace-nowrap ${["Approved", "Paid"].includes(h) ? "text-right" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="h-11">
              <td className="px-3 py-2"><Link href={`/applications/${c.id}`} className="text-[14px] font-semibold tracking-[0.01em] whitespace-nowrap tabular-nums text-info underline underline-offset-2 hover:text-navy-900">{c.caseNo}</Link></td>
              <td className="px-3 whitespace-nowrap"><time>{fmtDate(c.applicationDate)}</time></td>
              <td className="px-3">{c.diseaseName ?? "—"}</td>
              <td className="px-3">{c.hospitalName ?? "—"}</td>
              <td className="px-3 text-right"><MoneyText paise={c.approvedPaise} /></td>
              <td className="px-3 text-right"><MoneyText paise={c.paidPaise || null} /></td>
              <td className="px-3"><StatusBadge status={c.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage("people.read");
  const { id } = await params;
  const d = await getPerson(ctx, id);
  if (!d) notFound();
  const p = d.person;
  const areas = !p.isRedacted && can(ctx, "people.write") ? (await masterOptions()).areas : [];

  return (
    <>
      <PageHeader
        back={{ href: "/patients", label: "Patients" }}
        tile={p.isRedacted ? undefined : p.fullName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
        title={p.isRedacted ? <AliasChip code={p.personCode} className="text-h2" /> : p.fullName}
        meta={<><span className="font-mono">{p.personCode}</span>{!p.isRedacted && p.isDeceased && <span>· Deceased</span>}</>}
        actions={!p.isRedacted ? (
          <>
            {(can(ctx, "people.write") || can(ctx, "people.merge")) && <PersonTools person={p} areas={areas} canEdit={can(ctx, "people.write")} canMerge={can(ctx, "people.merge")} />}
            {can(ctx, "records.delete") && <DeleteButton kind="person" id={p.id} name={p.personCode} backTo="/patients" />}
          </>
        ) : undefined}
      />
      {p.watchFlag && (
        <div role="note" className="mb-4 flex items-start gap-2 rounded-sheet bg-pending-bg px-5 py-4 text-ui">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-pending" />
          <span>On the watch list{!p.isRedacted && p.watchNote ? `: ${p.watchNote}` : "."}</span>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={IndianRupee} label="Aid received, lifetime" value={formatINR(d.lifetimePaise)} rule="approved" />
        <StatCard icon={IndianRupee} label={`Aid received, FY ${ctx.fy}`} value={formatINR(d.fyPaise)} rule="info" />
        <StatCard icon={FileText} label="Cases" value={String(d.lifetimeCases)} />
      </div>

      <div className="mt-[22px] space-y-[22px]">
        <SheetPanel title="Identity" rule={p.isRedacted ? "redacted" : "info"}>
          {p.isRedacted ? (
            <div className="space-y-2 text-body">
              <p>{[p.gender && GENDER[p.gender], p.ageBand, maritalLabel(p.maritalStatus, p.gender)].filter(Boolean).join(" · ")}</p>
              <p className="flex items-center gap-1.5 text-label text-redacted"><EyeOff aria-hidden className="size-3.5" /> Identity hidden</p>
            </div>
          ) : (
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Father name">{p.fatherName}</Field>
              <Field label={spouseLabel(p.gender)}>{p.husbandName}</Field>
              <Field label="Marital status">{maritalLabel(p.maritalStatus, p.gender)}</Field>
              <Field label="Age · gender">{[p.age != null ? `${p.age} years` : null, p.gender && GENDER[p.gender]].filter(Boolean).join(" · ")}</Field>
              <Field label="Address">{[p.addressLine, p.areaName, p.city, p.pincode].filter(Boolean).join(", ")}</Field>
              <Field label="Mobile no." mono>{p.mobile || p.altMobile ? <span className="flex flex-wrap justify-end gap-x-3 sm:justify-start"><Tel value={p.mobile} /><Tel value={p.altMobile} /></span> : null}</Field>
              <Field label="Occupation">{p.occupation}</Field>
              <Field label="Religion">{p.religion}</Field>
              <Field label="ID">{p.idType !== "NONE" ? `${ID_TYPE[p.idType]} ending ${p.idNumberLast4 ?? "—"}` : null}</Field>
              {p.notes && <Field label="Notes">{p.notes}</Field>}
            </dl>
          )}
        </SheetPanel>
        <SheetPanel title="Cases as patient" action={<Pill tone="slate">{count(d.asPatient.length, "case")}</Pill>}><CaseTable rows={d.asPatient} empty="Never the patient on a case." /></SheetPanel>
        <SheetPanel title="Cases as applicant" action={<Pill tone="slate">{count(d.asApplicant.length, "case")}</Pill>}><CaseTable rows={d.asApplicant} empty="Never the applicant on a case." /></SheetPanel>
      </div>
    </>
  );
}
