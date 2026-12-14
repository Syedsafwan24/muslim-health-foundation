import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle, Printer } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { donorOptions, getDonation } from "@/lib/db/queries/donations";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { fmtDate, toDateInput } from "@/lib/fy";
import { amountInWords, formatINR } from "@/lib/money";
import { whatsappUrl } from "@/lib/phone";
import { addressText, bookRef, PAYMENT_MODE } from "@/lib/labels";
import { Field, PageHeader, Pill, SheetPanel } from "@/components/app/bits";
import { DeleteButton } from "@/components/app/delete-button";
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
  // Opens WhatsApp with the thanks typed; the clerk checks it and presses Send. No donor name in it.
  const thanks = d.cancelledAt ? null : whatsappUrl(d.donor.phone, `Assalamu Alaikum. Muslim Health Foundation, Bhatkal has received your donation of ${formatINR(d.amountPaise)} (${d.fundName}) on ${fmtDate(d.donationDate)}. Receipt no. ${d.receiptNo}. JazakAllahu khairan.`);
  return (
    <>
      <PageHeader
        back={{ href: "/donations", label: "Donations" }}
        title={<span className="font-mono">{d.receiptNo}</span>}
        meta={<>{d.cancelledAt ? <Pill tone="rejected">Cancelled</Pill> : d.isReceiptIssued ? <Pill tone="approved">Receipt issued</Pill> : <Pill tone="pending">Receipt not issued</Pill>}</>}
        actions={
          <>
            {!d.cancelledAt && <Button asChild><a href={`/api/export/receipt?id=${d.id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Print receipt</a></Button>}
            {thanks && <Button asChild variant="outline"><a href={thanks} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> WhatsApp</a></Button>}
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
            {can(ctx, "records.delete") && <DeleteButton kind="donation" id={d.id} name={`donation ${d.receiptNo}`} backTo="/donations" />}
          </>
        }
      />
      {!d.cancelledAt && (
        <SheetPanel title="Receipt preview" action={<span className="text-caption text-slate-body">20 × 10 cm, as printed on the receipt slip</span>} className="mb-[22px]">
          <ReceiptPaper
            org={await getSettings(["org.name", "org.address"])}
            receiptNo={d.receiptNo}
            book={bookRef(d)}
            date={fmtDate(d.donationDate)}
            donor={d.donor.name}
            address={addressText(d.donor.addressLine, d.donor.city)}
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
          <Field label="Receipt book">{bookRef(d)}</Field>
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
function ReceiptPaper({ org, receiptNo, book, date, donor, address, words, fund, mode, amount }: {
  org: Record<string, string>; receiptNo: string; book: string | null; date: string; donor: string; address: string; words: string; fund: string; mode: string; amount: string;
}) {
  const serif = "font-[Times_New_Roman,Times,serif] text-[17px] whitespace-nowrap";
  const line = "min-w-0 flex-1 border-b-[1.5px] border-dotted border-navy-700 px-1.5 text-[16px] font-semibold";
  return (
    <div className="overflow-x-auto rounded-[18px] bg-paper p-4 sm:p-7">
      <article aria-label={`Donation receipt ${receiptNo}`} className="mx-auto flex aspect-[2/1] w-[840px] flex-col bg-white p-[18px] text-navy-700 shadow-[0_18px_40px_-24px_rgba(22,33,61,0.5)]">
        <div className="flex flex-1 flex-col border-[1.5px] border-navy-700 px-[26px] pt-[12px] pb-[14px]">
          <div className="flex items-center gap-4">
            <MhfLogo className="size-[64px] shrink-0" />
            <div className="flex-1 text-center">
              <p className="font-[Times_New_Roman,Times,serif] text-[28px] font-bold tracking-[0.03em] uppercase">{org["org.name"] || "Muslim Health Foundation"} <span className="text-[16px] font-normal normal-case">(R)</span></p>
              <p className="mx-auto max-w-[560px] text-[14px]">{org["org.address"]}</p>
            </div>
          </div>
          <div className="mt-[6px] flex items-end justify-between gap-5">
            <p className="flex items-baseline gap-2"><span className={serif}>Receipt No.</span><span className="font-display text-[21px] font-bold tabular-nums text-rejected">{receiptNo}</span>{book && <span className="text-[12px]">{book}</span>}</p>
            <p className="flex w-60 items-end gap-1.5"><span className={serif}>Date:</span><span className={line}>{date}</span></p>
          </div>
          <p className="mt-2.5 flex items-end gap-1.5"><span className={serif}>Received with thanks from</span><span className={line}>{donor}</span></p>
          <p className="mt-2.5 flex items-end gap-1.5"><span className={line}>{address || " "}</span></p>
          <p className="mt-2.5 flex items-end gap-1.5"><span className={serif}>₹ (In Words)</span><span className={line}>{words}</span></p>
          <p className="mt-2.5 flex items-end gap-1.5"><span className={serif}>towards</span><span className={line}>{fund} fund</span><span className={serif}>by Cash / Cheque</span><span className={line}>{mode}</span></p>
          <div className="mt-auto flex items-end justify-between pt-2">
            <div className="min-w-[220px] border-[1.5px] border-navy-700 px-4 py-1"><span className="font-display text-[25px] font-extrabold tabular-nums">{amount}</span></div>
            <div className="text-center"><div className="h-[22px] w-[200px] border-b border-navy-700" /><p className="mt-1 text-[14px]">Authorised Signatory</p></div>
          </div>
        </div>
      </article>
    </div>
  );
}
