import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Printer, CalendarDays, Heart, List } from "lucide-react";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getDonor, getDonorForEdit } from "@/lib/db/queries/donations";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { fmtDate } from "@/lib/fy";
import { formatINR } from "@/lib/money";
import { DONOR_TYPE, PAYMENT_MODE } from "@/lib/labels";
import { EmptyState, Field, MoneyText, PageHeader, Pill, SheetPanel, StatCard, WhatsApp } from "@/components/app/bits";
import { DataTable } from "@/components/app/data-table";
import { DeleteButton } from "@/components/app/delete-button";
import { Button } from "@/components/ui/button";
import { DonationDialog, DonorDialog } from "../../donation-forms";

export const metadata: Metadata = { title: "Donor" };

export default async function DonorPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePage("donations.read");
  const { id } = await params;
  const d = await getDonor(ctx, id);
  if (!d) notFound();
  const canWrite = can(ctx, "donations.write");
  const [raw, funds, m] = canWrite ? await Promise.all([getDonorForEdit(ctx, id), activeFunds("donation"), masterOptions()]) : [null, [], null];
  const donor = d.donor;
  return (
    <>
      <PageHeader
        back={{ href: "/donations/donors", label: "Donors" }}
        title={donor.name}
        meta={<><span className="font-mono">{donor.donorCode}</span> · {DONOR_TYPE[donor.type]}{donor.isAnonymous && <Pill tone="redacted">Anonymous</Pill>}</>}
        actions={
          <>
            <Button variant="outline" asChild><a href={`/api/export/donor-statement?id=${donor.id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Annual statement</a></Button>
            {raw && (
              <DonorDialog initial={{
                id: raw.id, name: raw.name, type: raw.type, phone: raw.phone ?? "", email: raw.email ?? "", addressLine: raw.addressLine ?? "", city: raw.city ?? "",
                country: raw.country ?? "", panLast4: raw.panLast4 ?? "", isAnonymous: raw.isAnonymous, notes: raw.notes ?? "",
              }} />
            )}
            {canWrite && m && <DonationDialog donors={[{ id: donor.id, label: donor.name, hint: donor.donorCode }]} defaultDonorId={donor.id} funds={funds.map((f) => ({ id: f.id, name: f.name }))} banks={m.banks} />}
            {can(ctx, "records.delete") && <DeleteButton kind="donor" id={donor.id} name={`donor ${donor.donorCode}`} backTo="/donations/donors" />}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Heart} label="Lifetime given" value={formatINR(d.lifetimePaise)} rule="zakat" />
        <StatCard icon={List} label="Donations" value={String(d.donations.filter((x) => !x.cancelled).length)} />
        <StatCard icon={CalendarDays} label="Last donation" value={d.donations[0] ? fmtDate(d.donations[0].donationDate) : "—"} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-12">
        <SheetPanel title="Contact" className="xl:col-span-4">
          <dl className="space-y-3">
            <Field label="Mobile (WhatsApp)"><WhatsApp phone={donor.phone} /></Field>
            <Field label="Email">{donor.email}</Field>
            <Field label="Address">{[donor.addressLine, donor.city, donor.country].filter(Boolean).join(", ")}</Field>
            <Field label="PAN">{donor.panLast4 ? `ending ${donor.panLast4}` : null}</Field>
            <Field label="Notes">{donor.notes}</Field>
          </dl>
        </SheetPanel>
        <div className="xl:col-span-8">
          <h2 className="mb-3 font-display text-h3 font-bold text-navy-900">Donation history</h2>
          <DataTable
            caption="Donation history"
            columns={[
              { id: "receipt", header: "Receipt", hideable: false, phone: "title" },
              { id: "date", header: "Date", hideable: false, phone: "sub" },
              { id: "fund", header: "Fund", hideable: false, phone: "sub" },
              { id: "mode", header: "Mode", hideable: false, phone: "sub" },
              { id: "purpose", header: "Purpose", hideable: false, phone: "sub" },
              { id: "amount", header: "Amount", align: "right", hideable: false, phone: "amount" },
            ]}
            rows={d.donations.map((x) => ({
              id: x.id, href: `/donations/${x.id}`, tone: x.cancelled ? "muted" : undefined,
              cells: {
                receipt: <span className="whitespace-nowrap"><span className="text-[14px] font-semibold tracking-[0.01em] tabular-nums text-rejected underline underline-offset-2">{x.receiptNo}</span>{x.cancelled && <Pill tone="rejected" className="ml-2">Cancelled</Pill>}</span>,
                date: <time>{fmtDate(x.donationDate)}</time>, fund: x.fundName, mode: PAYMENT_MODE[x.mode], purpose: x.purposeNote ?? "—",
                amount: <MoneyText paise={x.amountPaise} className={x.cancelled ? "line-through" : undefined} />,
              },
            }))}
            empty={<EmptyState icon={Heart}>No donations yet.</EmptyState>}
          />
        </div>
      </div>
    </>
  );
}
