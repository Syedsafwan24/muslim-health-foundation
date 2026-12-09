import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Circle, EyeOff, Lock, MessageCircle, Printer } from "lucide-react";
import { getViewContext, requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getApplication, getApplicationHistory } from "@/lib/db/queries/applications";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { getSetting } from "@/lib/settings";
import { fmtDate, fmtDateTime } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import {
  AUDIT_ACTION, CASE_DOCUMENTS, GENDER, maritalLabel, PAYMENT_MODE, RELATION, SIGNED_COPY, TOWARDS, spouseLabel,
} from "@/lib/labels";
import { EDITABLE, isLocked, PAYABLE, REJECTABLE, STATUS_LABEL } from "@/lib/applications/transitions";
import type { PersonView } from "@/lib/redact";
import { AliasChip, Field, MoneyText, PageHeader, PaymentStatusBadge, Pill, SheetPanel, StatusBadge, Tel } from "@/components/app/bits";
import { DeleteButton } from "@/components/app/delete-button";
import { approvedOnly } from "@/lib/db/queries/shared";
import { Button } from "@/components/ui/button";
import { readParams, type SearchParams } from "@/lib/params";
import {
  PaymentForm, PaymentRowActions, RevealBanner, RevealButton, DraftActions, DocumentSlots, CaseDecisionButton, CloseFileButton, ApproveButton,
} from "./case-client";

export const metadata: Metadata = { title: "Case" };

const TABS = [
  { id: "application", label: "Application" },
  { id: "documents", label: "Documents" },
  { id: "payments", label: "Payments" },
  { id: "history", label: "History" },
] as const;

export default async function CasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const ctx = await requirePage("applications.read");
  const { id } = await params;
  const sp = await readParams(searchParams);
  const tabs = TABS.filter((t) => t.id !== "payments" || can(ctx, "payments.read"));
  const tab = sp.oneOf("tab", tabs.map((t) => t.id)) ?? "application";
  const a = await getApplication(ctx, id);
  if (!a) notFound();

  const canWrite = can(ctx, "applications.write") && EDITABLE(a) && !a.masked;
  const canPay = can(ctx, "payments.write") && PAYABLE.includes(a.status);
  const locked = isLocked(a);
  const canReject = can(ctx, "applications.decide") && REJECTABLE.includes(a.status) && !locked && a.paidPaise === 0n;
  const canReopen = can(ctx, "applications.reopen") && (!!a.lockedAt || a.status === "REJECTED");
  const canApprove = can(ctx, "applications.decide") && a.status === "COMMITTEE_REVIEW" && !a.masked;
  const canCloseFile = can(ctx, "applications.reopen") && !locked && a.status !== "DRAFT" && a.payments.length > 0;
  const whatsapp = a.status === "DRAFT" || a.masked ? null : whatsappLink(a);

  return (
    <>
      <PageHeader
        actionsAlign="start"
        back={{ href: "/applications", label: "Applications" }}
        title={a.status === "DRAFT" ? "Unfinished entry" : <span className="font-mono">{a.caseNo}</span>}
        meta={
          <>
            <StatusBadge status={a.status} />
            <span>Date {fmtDate(a.applicationDate)} · entered by {a.createdByName}</span>
          </>
        }
        actions={
          <>
            {a.canReveal && <RevealButton applicationId={a.id} caseNo={a.caseNo} />}
            {canWrite && (
              <Button variant="outline" asChild>
                <Link href={`/applications/${a.id}/edit`}>Edit application</Link>
              </Button>
            )}
            {whatsapp && (
              <Button variant="outline" asChild>
                <a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> WhatsApp</a>
              </Button>
            )}
            {/* On phones these two live in the bar at the bottom of the screen. */}
            <span className={canApprove ? "contents max-md:hidden" : "contents"}>
              {canApprove && <ApproveButton id={a.id} caseNo={a.caseNo} maxPaise={a.approxExpensePaise} />}
              {canReject && <CaseDecisionButton id={a.id} caseNo={a.caseNo} kind="reject" />}
            </span>
            {canReopen && <CaseDecisionButton id={a.id} caseNo={a.caseNo} kind="reopen" />}
            {canCloseFile && <CloseFileButton id={a.id} caseNo={a.caseNo} />}
            {a.status !== "DRAFT" && can(ctx, "reports.export") && (
              <Button variant="outline" asChild>
                <a href={`/api/export/case-sheet?id=${a.id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Case sheet</a>
              </Button>
            )}
            {a.status !== "DRAFT" && !a.masked && can(ctx, "records.delete") && <DeleteButton kind="case" id={a.id} name={`case ${a.caseNo}`} backTo="/applications" />}
          </>
        }
      />

      {a.status === "COMMITTEE_REVIEW" && (
        <div role="note" className="mb-4 rounded-sheet bg-pending-bg px-5 py-4 text-ui text-navy-900">
          <p className="font-medium">This application is pending a decision.</p>
          <p className="mt-1">{can(ctx, "applications.decide") ? "Approve it with the amount MHF will pay, or reject it with remarks." : "The general secretary or super admin approves it with the amount, or rejects it."} Payments can be recorded once it is approved.</p>
        </div>
      )}
      {a.status === "REJECTED" && (
        <div role="note" className="mb-4 rounded-sheet bg-rejected-bg px-5 py-4 text-ui text-navy-900">
          <p className="font-medium text-rejected">This application was rejected.</p>
          {a.rejectionReason && <p className="mt-1 whitespace-pre-line">Remarks: {a.rejectionReason}</p>}
        </div>
      )}
      {a.lockedAt && a.status !== "REJECTED" && (
        <div role="note" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sheet bg-sheet px-5 py-4 shadow-sheet text-ui text-navy-900">
          <Lock aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 basis-60">Payment made, file closed on {fmtDate(a.lockedAt)}. The application and its documents can no longer be changed, except adding the signed copy{can(ctx, "applications.reopen") ? "." : ". Only the super admin can reopen it."}</span>
          {can(ctx, "attachments.write") && !a.masked && a.payments.length > 0 && !a.attachments.some((f) => f.type === SIGNED_COPY.type) && tab !== "documents" && (
            <Button asChild variant="outline" size="sm"><Link href={`/applications/${a.id}?tab=documents`}>Add signed copy</Link></Button>
          )}
        </div>
      )}
      {a.grantExpiresAt && <RevealBanner applicationId={a.id} expiresAt={a.grantExpiresAt.toISOString()} />}
      {a.watch.map((w) => (
        <div key={w.personCode} role="note" className="mb-4 flex items-start gap-2 rounded-sheet bg-pending-bg px-5 py-4 text-ui text-navy-900">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-pending" />
          <span><span className="font-mono">{w.personCode}</span> is on the watch list{w.note ? `: ${w.note}` : "."}</span>
        </div>
      ))}
      {a.bounced && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-sheet bg-rejected-bg px-5 py-4 text-ui text-rejected">
          <AlertTriangle aria-hidden className="size-4" /> A payment on this case bounced.{can(ctx, "payments.read") && " See the Payments tab."}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Approved (INR)" value={approvedOnly(a.status, a.approvedAmountPaise) == null ? "—" : formatINR(a.approvedAmountPaise)} rule="info" />
        <Stat label="Paid" value={formatINR(a.paidPaise)} rule="approved" />
        <Stat label="Approx hospital expenses" value={formatINR(a.approxExpensePaise)} className="max-xl:col-span-2" />
        <Stat label="Hospital" value={a.hospital?.name ?? "—"} small sub={a.hospital?.city} className="max-xl:col-span-2" />
      </div>

      <nav aria-label="Case sections" className="mt-6 flex flex-wrap gap-1 rounded-[24px] bg-sheet p-1 shadow-sheet sm:w-fit sm:rounded-full" data-print-hide>
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/applications/${a.id}${t.id === "application" ? "" : `?tab=${t.id}`}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-ui font-bold whitespace-nowrap ${tab === t.id ? "bg-navy-700 text-white [&>span]:text-white/75" : "text-slate-body hover:bg-navy-50 hover:text-navy-900"}`}
          >
            {t.label}
            {t.id === "documents" && <span className="ml-1.5 text-caption tabular-nums text-slate-body">{a.attachments.length}</span>}
            {t.id === "payments" && !!a.payments.length && <span className="ml-1.5 text-caption tabular-nums text-slate-body">{a.payments.length}</span>}
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {tab === "application" && <ApplicationTab a={a} />}
        {tab === "documents" && <DocumentsTab a={a} canUpload={can(ctx, "attachments.write") && !a.masked && !locked} canUploadSigned={can(ctx, "attachments.write") && !a.masked && a.status !== "REJECTED"} canVerify={can(ctx, "attachments.write") && !a.masked} />}
        {tab === "payments" && <PaymentsTab a={a} canPay={canPay} canManage={can(ctx, "payments.write")} />}
        {tab === "history" && <HistoryTab id={a.id} masked={a.masked} />}
      </div>

      {/* Phones: the next step stays in reach at the bottom while reading a long case. */}
      {(canApprove || (canPay && tab !== "payments")) && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 grid auto-cols-fr grid-flow-col gap-2 bg-sheet px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-sheet md:hidden [&_button]:w-full" data-print-hide>
          {canApprove ? (
            <>
              {canReject && <CaseDecisionButton id={a.id} caseNo={a.caseNo} kind="reject" />}
              <ApproveButton id={a.id} caseNo={a.caseNo} maxPaise={a.approxExpensePaise} />
            </>
          ) : (
            <Button asChild><Link href={`/applications/${a.id}?tab=payments`}>Record payment</Link></Button>
          )}
        </div>
      )}
    </>
  );
}

type A = NonNullable<Awaited<ReturnType<typeof getApplication>>>;

/**
 * Click-to-send: opens WhatsApp with the message typed; the clerk checks it and presses Send.
 * The text carries the case number and amounts, never the patient's name.
 */
function whatsappLink(a: A): string | null {
  const person = [a.applicant, a.patient].find((p) => !p.isRedacted && p.mobile);
  if (!person || person.isRedacted || !person.mobile) return null;
  const hospital = a.hospital ? ` to ${a.hospital.name}` : "";
  const body =
    a.status === "REJECTED" ? `your application ${a.caseNo} could not be approved. Please contact the office for details.`
    : a.status === "COMMITTEE_REVIEW" ? `your application ${a.caseNo} has been received and is waiting for a decision. We will inform you.`
    : a.status === "PAID" || a.status === "CLOSED" ? `${formatINR(a.paidPaise)} has been paid${hospital} for case ${a.caseNo}.`
    : a.paidPaise > 0n ? `${formatINR(a.paidPaise)} of ${formatINR(a.approvedAmountPaise)} has been paid${hospital} for case ${a.caseNo}.`
    : `your application ${a.caseNo} has been approved for ${formatINR(a.approvedAmountPaise)}. The payment will be made${hospital}.`;
  const text = `Assalamu Alaikum. Muslim Health Foundation, Bhatkal: ${body}`;
  return `https://wa.me/91${person.mobile}?text=${encodeURIComponent(text)}`;
}

function Stat({ label, value, rule = "navy", small, sub, className }: { label: string; value: string; rule?: "navy" | "info" | "approved"; small?: boolean; sub?: string | null; className?: string }) {
  return (
    <SheetPanel className={`h-full ${className ?? ""}`} bodyClassName="px-4 py-4 sm:px-5 sm:py-5">
      <div className={small ? "font-display text-h3 font-extrabold text-navy-900 sm:text-[20px] sm:leading-7" : "font-display text-h2 font-extrabold tabular-nums tracking-[-0.02em] text-navy-900 [overflow-wrap:anywhere] sm:text-[28px] sm:leading-9"}>{value}</div>
      <div className="mt-1.5 flex items-start gap-2 text-caption text-slate-body">
        <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${rule === "approved" ? "bg-approved" : rule === "info" ? "bg-info" : "bg-navy-700"}`} />
        {sub ? `${label} · ${sub}` : label}
      </div>
    </SheetPanel>
  );
}

function PersonBlock({ title, p, extra }: { title: string; p: PersonView; extra?: React.ReactNode }) {
  if (p.isRedacted) {
    return (
      <SheetPanel title={title} rule="redacted">
        <div className="space-y-2">
          <AliasChip code={p.personCode} className="text-ui" />
          <p className="text-body text-navy-900">{[p.gender && GENDER[p.gender], p.ageBand, maritalLabel(p.maritalStatus, p.gender)].filter(Boolean).join(" · ")}</p>
          <p className="flex items-center gap-1.5 text-label text-redacted"><EyeOff aria-hidden className="size-3.5" /> Identity hidden for this meeting</p>
          {extra}
        </div>
      </SheetPanel>
    );
  }
  return (
    <SheetPanel title={title} action={<Link href={`/people/${p.id}`} className="font-mono text-mono-sm text-info underline underline-offset-2 hover:text-navy-900">{p.personCode}</Link>}>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{p.fullName}</Field>
        <Field label="Father name">{p.fatherName}</Field>
        <Field label={spouseLabel(p.gender)}>{p.husbandName}</Field>
        <Field label="Address" className="sm:col-span-2">{p.addressLine}</Field>
        <Field label="Marital status">{maritalLabel(p.maritalStatus, p.gender)}</Field>
        <Field label="Age · gender">{[p.age != null ? `${p.age} years` : null, p.gender && GENDER[p.gender]].filter(Boolean).join(" · ")}</Field>
        <Field label="Occupation">{p.occupation}</Field>
        <Field label="Religion">{p.religion}</Field>
        <Field label="Mobile no." mono><Tel value={p.mobile} /></Field>
        {extra}
      </dl>
    </SheetPanel>
  );
}

function ApplicationTab({ a }: { a: A }) {
  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <div className="space-y-6 xl:col-span-8">
        <PersonBlock title={a.patientIsApplicant ? "Applicant (also the patient)" : "Applicant"} p={a.applicant} />
        {!a.patientIsApplicant && <PersonBlock title="Patient" p={a.patient} extra={<Field label="Dependent">{a.dependentCount}</Field>} />}
        <SheetPanel title="Case">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {!a.patientIsApplicant && <Field label="Applicant relation with patient">{RELATION[a.relation]}</Field>}
            {a.patientIsApplicant && <Field label="Dependent">{a.dependentCount}</Field>}
            {!a.masked && <Field label="Introduced by">{a.introducedByName}</Field>}
            {!a.masked && <Field label="Attending Dr.">{a.attendingDoctor}</Field>}
            <Field label="Major problem of the patient" className="sm:col-span-2">{a.disease ? `${a.disease.name} (${a.disease.categoryName})` : <span className="whitespace-pre-line">{a.majorProblem}</span>}</Field>
            <Field label="Approx hospital expenses"><MoneyText paise={a.approxExpensePaise} /></Field>
            <Field label="Monthly income of the patient"><MoneyText paise={a.eligibility.monthlyIncomePaise} /></Field>
            <Field label="Family income (per month)"><MoneyText paise={a.eligibility.familyIncomePaise} /></Field>
            <Field label="Name of the hospital">{a.hospital ? `${a.hospital.name}${a.hospital.city ? `, ${a.hospital.city}` : ""}` : null}</Field>
          </dl>
        </SheetPanel>
      </div>

      <aside className="space-y-6 xl:col-span-4">
        {a.status === "DRAFT" && (
          <SheetPanel title="Draft">
            <DraftActions id={a.id} />
          </SheetPanel>
        )}
        <SheetPanel title="Prior aid" rule={a.repeatCount > 1 ? "pending" : "navy"}>
          <div className="space-y-4 text-ui">
            <PriorLine label="Applicant" prior={a.applicantPrior} />
            {a.patientPrior && <PriorLine label="Patient" prior={a.patientPrior} />}
            {a.repeatCount > 1 && (
              <p className="flex items-center gap-2 font-medium text-pending">
                <AlertTriangle aria-hidden className="size-4" /> {ordinal(a.repeatCount)} application in 12 months
              </p>
            )}
          </div>
        </SheetPanel>
        <SheetPanel title="Documents" rule={a.missingDocuments.length ? "pending" : "approved"}>
          <ChecklistView present={a.presentTypes} />
          <Link href={`/applications/${a.id}?tab=documents`} className="mt-3 inline-block text-label text-info underline underline-offset-2 hover:text-navy-900">Open documents</Link>
        </SheetPanel>
        {a.earmarks.length > 0 && (
          <SheetPanel title="Funded by donor" rule="zakat">
            <ul className="space-y-2 text-ui">
              {a.earmarks.map((d) => (
                <li key={d.receiptNo} className="flex justify-between gap-2"><span>{d.donorName} <span className="font-mono text-caption text-slate-body">{d.receiptNo}</span></span><MoneyText paise={d.amountPaise} /></li>
              ))}
            </ul>
          </SheetPanel>
        )}
      </aside>
    </div>
  );
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function PriorLine({ label, prior }: { label: string; prior: A["applicantPrior"] }) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-label text-slate-body">{label}</span>
        <span className="font-mono text-mono-sm">{prior.personCode}</span>
        {prior.watchFlag && <Pill tone="pending">Watch</Pill>}
      </div>
      <p className="mt-0.5 text-navy-900">
        {prior.cases === 0 ? "No previous cases" : `${prior.cases} previous ${prior.cases === 1 ? "case" : "cases"} · ${formatINR(prior.totalPaise)}${prior.lastAidAt ? ` · last ${fmtDate(prior.lastAidAt)}` : ""}`}
      </p>
    </div>
  );
}

function ChecklistView({ present }: { present: string[] }) {
  return (
    <ul className="grid grid-cols-1 gap-1.5 text-ui sm:grid-cols-2 xl:grid-cols-1">
      {CASE_DOCUMENTS.map((d) => {
        const ok = present.includes(d.type) || (d.type === "HOSPITAL_BILL" && present.includes("RECEIPT"));
        return (
          <li key={d.type} className="flex items-center gap-2">
            {ok ? <CheckCircle2 aria-hidden className="size-4 text-approved" /> : <Circle aria-hidden className="size-4 text-pending" />}
            <span className={ok ? "" : "text-pending"}>{d.label}</span>
            <span className="sr-only">{ok ? "present" : "missing"}</span>
          </li>
        );
      })}
    </ul>
  );
}

async function DocumentsTab({ a, canUpload, canUploadSigned, canVerify }: { a: A; canUpload: boolean; canUploadSigned: boolean; canVerify: boolean }) {
  const maxMb = await getSetting("documents.maxFileMb");
  return (
    <SheetPanel title="Documents" rule={a.missingDocuments.length ? "pending" : "approved"}>
      <DocumentSlots applicationId={a.id} files={a.attachments} maxMb={maxMb} canUpload={canUpload} canVerify={canVerify} canDelete={canUpload && !["PAID", "CLOSED"].includes(a.status)}
        signed={a.payments.length > 0 ? { canUpload: canUploadSigned } : undefined} />
      {a.masked && <p className="mt-3 text-label text-redacted">Documents are locked while identities are hidden.</p>}
    </SheetPanel>
  );
}

async function PaymentsTab({ a, canPay, canManage }: { a: A; canPay: boolean; canManage: boolean }) {
  const canExportReceipt = can(await getViewContext(), "reports.export");
  const [funds, m] = canPay ? await Promise.all([activeFunds("aid"), masterOptions()]) : [[], null];
  const remaining = (a.approvedAmountPaise ?? 0n) - a.paidPaise;
  return (
    <div className="space-y-6">
      <SheetPanel title="Payments against this case" bodyClassName="p-0" action={<span className="text-ui text-slate-body">Paid <MoneyText paise={a.paidPaise} /> of <MoneyText paise={a.approvedAmountPaise} /></span>}>
        {a.payments.length === 0 ? (
          <p className="px-5 py-6 text-body text-slate-body">{canPay ? "No payments yet. Record the first payment below." : "No payments yet."}</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="table-soft w-full text-ui">
              <caption className="sr-only">Payments</caption>
              <thead className="text-left text-slate-body">
                <tr>
                  {["Voucher", "Date", "Mode", "Cheque / ref", "Payee", "Towards", "Amount", "Status", ""].map((h) => <th key={h} scope="col" className={`px-3 py-3 text-caption font-semibold whitespace-nowrap ${h === "Amount" ? "text-right" : ""}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {a.payments.map((p) => (
                  <tr key={p.id} className="h-[var(--row-h)] border-b border-rule last:border-b-0">
                    <td className="px-3 font-mono text-mono-sm"><Link href={`/payments/${p.id}`} className="text-info underline underline-offset-2 hover:text-navy-900">{p.voucherNo}</Link></td>
                    <td className="px-3"><time>{fmtDate(p.paymentDate)}</time></td>
                    <td className="px-3">{PAYMENT_MODE[p.mode]}</td>
                    <td className="px-3 font-mono text-mono-sm">{p.chequeNo ?? p.referenceNo ?? "—"}</td>
                    <td className="px-3">{p.hospitalName ?? p.payeeName ?? (p.payeeName === undefined ? <span className="text-redacted">Hidden</span> : "—")}</td>
                    <td className="px-3">{TOWARDS[p.towards]}</td>
                    <td className="px-3 text-right font-mono"><MoneyText paise={p.amountPaise} /></td>
                    <td className="px-3">
                      <PaymentStatusBadge status={p.status} />
                      {p.isReversal && <Pill tone="slate" className="ml-1">Reversal</Pill>}
                      {p.reversed && <Pill tone="rejected" className="ml-1">Reversed</Pill>}
                    </td>
                    <td className="px-3 text-right">
                      <span className="inline-flex items-center gap-1">
                        <PaymentRowActions id={p.id} voucherNo={p.voucherNo} status={p.status} canManage={canManage && !p.isReversal && !p.reversed}
                          receipt={canExportReceipt && !p.isReversal && !p.reversed && p.status !== "CANCELLED" && p.status !== "BOUNCED"} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SheetPanel>
      {canPay && m && (
        <SheetPanel title="Record payment" rule="approved">
          <PaymentForm
            applicationId={a.id}
            remainingPaise={remaining > 0n ? remaining : 0n}
            funds={funds.map((f) => ({ id: f.id, name: f.name }))}
            banks={m.banks.filter((b) => b.isOwnAccount).concat(m.banks.filter((b) => !b.isOwnAccount))}
            hospitals={m.hospitals}
            defaultHospitalId={a.hospital?.id ?? null}
          />
        </SheetPanel>
      )}
      {!canPay && a.status !== "PAID" && a.status !== "CLOSED" && a.status !== "REJECTED" && canManage && (
        <p className="text-ui text-slate-body">Payments can be recorded once the case is approved.</p>
      )}
    </div>
  );
}

async function HistoryTab({ id, masked }: { id: string; masked: boolean }) {
  const ctx = await getViewContext();
  const items = await getApplicationHistory(ctx, id, masked);
  return (
    <SheetPanel title="History" bodyClassName="px-5 pt-2 pb-5 sm:px-6">
      <ol>
        {items.map((h, i) => (
          <li key={i} className={`grid grid-cols-[minmax(0,7.5rem)_1.25rem_1fr] gap-x-3 rounded-control sm:grid-cols-[9rem_1.25rem_1fr] ${h.highlight ? "bg-redacted-bg" : ""}`}>
            <time className="pt-0.5 pb-5 text-caption text-slate-body tabular-nums">{fmtDateTime(h.at)}</time>
            {/* Timeline: a dot per entry on a thin line that stops at the last one. */}
            <span aria-hidden className="relative flex justify-center">
              {i < items.length - 1 && <span className="absolute top-3 bottom-0 w-0.5 bg-navy-100" />}
              <span className={`relative mt-1.5 size-2.5 rounded-full ${i === items.length - 1 && h.kind !== "status" ? "bg-approved" : "bg-navy-700"}`} />
            </span>
            <div className="min-w-0 pb-5 text-ui">
              {h.kind === "status" ? (
                <p>
                  {STATUS_LABEL[h.action as keyof typeof STATUS_LABEL] ? <StatusBadge status={h.action as keyof typeof STATUS_LABEL} /> : null}
                  {h.actor && <span className="ml-2 text-slate-body">by {h.actor}</span>}
                </p>
              ) : (
                <p className={h.highlight ? "font-bold text-redacted" : "font-bold text-navy-900"}>
                  {h.action === "REVEAL_IDENTITY" ? `Identity revealed by ${h.actor ?? "—"}` : h.text?.replace(/ for case \S+$/, "") || AUDIT_ACTION[h.action as keyof typeof AUDIT_ACTION]}
                  {h.action !== "REVEAL_IDENTITY" && h.actor && <span className="ml-2 font-normal text-slate-body">by {h.actor}</span>}
                </p>
              )}
              {h.reason && <p className="mt-0.5 text-slate-body">{h.reason}</p>}
            </div>
          </li>
        ))}
      </ol>
    </SheetPanel>
  );
}
