import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { donorOptions, getDonation } from "@/lib/db/queries/donations";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { fmtDate, toDateInput } from "@/lib/fy";
import { amountInWords, formatINR } from "@/lib/money";
import { PAYMENT_MODE } from "@/lib/labels";
import { Field, PageHeader, Pill, SheetPanel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { MhfLogo } from "@/components/app/mhf-logo";
import { getSettings } from "@/lib/settings";
import { DonationActions, DonationDialog } from "../donation-forms";

export const metadata: Metadata = { title: "Donation" };

export default async function DonationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage("donations.read");
  const { id } = await params;
  const d = await getDonation(ctx, id);
  if (!d) notFound();
  const canEdit = can(ctx, "donations.write") && !d.cancelledAt && !d.isReceiptIssued;
  const [donors, funds, m] = canEdit ? await Promise.all([donorOptions(ctx), activeFunds("donation"), masterOptions()]) : [[], [], null];
  return (
    <>
      <PageHeader
        back={{ href: "/donations", label: "Donations" }}
        title={<span className="font-mono">{d.receiptNo}</span>}
        meta={<>{d.cancelledAt ? <Pill tone="rejected">Cancelled</Pill> : d.isReceiptIssued ? <Pill tone="approved">Receipt issued</Pill> : <Pill tone="pending">Receipt not issued</Pill>}</>}
        actions={
          <>
            {!d.cancelledAt && <Button asChild><a href={`/api/export/receipt?id=${d.id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Print receipt</a></Button>}
            {canEdit && m && (
              <DonationDialog
                donors={donors}
                funds={funds.map((f) => ({ id: f.id, name: f.name }))}
                banks={m.banks}
                initial={{
                  id: d.id, receiptNo: d.receiptNo, donorId: d.donor.id, fundId: d.fundId, amountPaise: d.amountPaise, donationDate: toDateInput(d.donationDate),
                  mode: d.mode, bankId: d.bankId ?? "", referenceNo: d.referenceNo ?? "", chequeNo: d.chequeNo ?? "", purposeNote: d.purposeNote ?? "", earmarkCaseNo: d.earmark?.caseNo ?? "",
                }}
              />
            )}
            {can(ctx, "donations.write") && <DonationActions id={d.id} receiptNo={d.receiptNo} cancelled={!!d.cancelledAt} issued={d.isReceiptIssued} />}
          </>
        }
      />
      {!d.cancelledAt && (
        <SheetPanel title="Receipt preview" action={<span className="text-caption text-slate-body">A5 landscape, as printed from the receipt book</span>} className="mb-[22px]">
          <ReceiptPaper
            org={await getSettings(["org.name", "org.address"])}
            receiptNo={d.receiptNo}
            date={fmtDate(d.donationDate)}
            donor={d.donor.name}
            address={[d.donor.addressLine, d.donor.city].filter(Boolean).join(", ")}
            words={amountInWords(d.amountPaise)}
            fund={d.fundName}
            mode={`${PAYMENT_MODE[d.mode]}${d.chequeNo ?? d.referenceNo ? ` · ${d.chequeNo ?? d.referenceNo}` : ""}`}
            amount={formatINR(d.amountPaise)}
          />
        </SheetPanel>
      )}
      <SheetPanel
        title="Donation"
        rule={d.cancelledAt ? "rejected" : "zakat"}
        action={
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className={`font-display text-h2 font-extrabold tabular-nums ${d.cancelledAt ? "text-slate-body line-through" : "text-navy-900"}`}>{formatINR(d.amountPaise)}</span>
            <span className="text-caption text-slate-body">{amountInWords(d.amountPaise)}</span>
          </span>
        }
      >
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Donor"><Link href={`/donations/donors/${d.donor.id}`} className="text-info underline underline-offset-2 hover:text-navy-900">{d.donor.name}</Link> <span className="font-mono text-caption text-slate-body">{d.donor.donorCode}</span></Field>
          <Field label="Date">{fmtDate(d.donationDate)}</Field>
          <Field label="Fund">{d.fundName}</Field>
          <Field label="Mode">{PAYMENT_MODE[d.mode]}</Field>
          <Field label="Bank">{d.bankName}</Field>
          <Field label="Cheque / reference" mono>{d.chequeNo ?? d.referenceNo}</Field>
          <Field label="Purpose">{d.purposeNote}</Field>
          <Field label="For case">{d.earmark ? <Link href={`/applications/${d.earmark.id}`} className="font-mono text-info underline underline-offset-2 hover:text-navy-900">{d.earmark.caseNo}</Link> : null}</Field>
          {d.cancelledAt && <Field label="Cancelled">{`${fmtDate(d.cancelledAt)} — ${d.cancelReason ?? ""}`}</Field>}
        </dl>
      </SheetPanel>
    </>
  );
}

/**
 * On-screen look of the printed receipt (the PDF behind "Print receipt" is the real one). Shown here so
 * the clerk can check it before printing; opening the PDF is what gets logged as an export.
 */
function ReceiptPaper({ org, receiptNo, date, donor, address, words, fund, mode, amount }: {
  org: Record<string, string>; receiptNo: string; date: string; donor: string; address: string; words: string; fund: string; mode: string; amount: string;
}) {
  const serif = "font-[Times_New_Roman,Times,serif] text-[19px] whitespace-nowrap";
  const line = "min-w-0 flex-1 border-b-[1.5px] border-dotted border-navy-700 px-1.5 pb-0.5 text-[18px] font-semibold";
  return (
    <div className="overflow-x-auto rounded-[18px] bg-paper p-4 sm:p-7">
      <article aria-label={`Donation receipt ${receiptNo}`} className="mx-auto flex aspect-[210/148] w-[840px] flex-col bg-white p-[22px] text-navy-700 shadow-[0_18px_40px_-24px_rgba(22,33,61,0.5)]">
        <div className="flex flex-1 flex-col border-[1.5px] border-navy-700 px-[30px] pt-[18px] pb-[22px]">
          <div className="flex items-center gap-4">
            <MhfLogo className="size-[76px] shrink-0" />
            <div className="flex-1 text-center">
              <p className="font-[Times_New_Roman,Times,serif] text-[31px] font-bold tracking-[0.03em] uppercase">{org["org.name"] || "Muslim Health Foundation"} <span className="text-[16px] font-normal normal-case">(R)</span></p>
              <p className="mx-auto mt-1 max-w-[480px] text-[15px]">{org["org.address"]}</p>
            </div>
          </div>
          <div className="mt-[18px] flex items-end justify-between gap-5">
            <p className="flex items-baseline gap-2"><span className={serif}>Receipt No.</span><span className="font-display text-[24px] font-bold tabular-nums text-rejected">{receiptNo}</span></p>
            <p className="flex w-60 items-end gap-1.5"><span className={serif}>Date:</span><span className={line}>{date}</span></p>
          </div>
          <p className="mt-4 flex items-end gap-1.5"><span className={serif}>Received with thanks from</span><span className={line}>{donor}</span></p>
          <p className="mt-4 flex items-end gap-1.5"><span className={line}>{address || " "}</span></p>
          <p className="mt-4 flex items-end gap-1.5"><span className={serif}>₹ (In Words)</span><span className={line}>{words}</span></p>
          <p className="mt-4 flex items-end gap-1.5"><span className={serif}>towards</span><span className={line}>{fund} fund</span><span className={serif}>by Cash / Cheque</span><span className={line}>{mode}</span></p>
          <div className="mt-auto flex items-end justify-between pt-5">
            <div className="min-w-[220px] border-[1.5px] border-navy-700 px-4 py-2"><span className="font-display text-[28px] font-extrabold tabular-nums">{amount}</span></div>
            <div className="text-center"><div className="h-[34px] w-[200px] border-b border-navy-700" /><p className="mt-1.5 text-[15px]">Authorised Signatory</p></div>
          </div>
        </div>
      </article>
    </div>
  );
}
