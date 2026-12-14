import { NextResponse } from "next/server";
import { requireViewContext } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { getSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime, fromDateInput, isFiscalYear } from "@/lib/fy";
import { fyBounds } from "@/lib/fy/db";
import { amountInWords, formatINR } from "@/lib/money";
import {
  addressText, bookRef, GENDER, maritalLabel, PAYEE_TYPE, PAYMENT_MODE, PAYMENT_STATUS, RELATION, TOWARDS, AUDIT_ACTION, spouseLabel,
} from "@/lib/labels";
import { STATUS_LABEL } from "@/lib/applications/transitions";
import type { PersonView, ViewContext } from "@/lib/redact";
import { getApplication } from "@/lib/db/queries/applications";
import { getPayment } from "@/lib/db/queries/payments";
import { getDonation, getDonor } from "@/lib/db/queries/donations";
import { listAudit } from "@/lib/db/queries/admin";
import { canViewReport, cellText, fyPeriod, REPORTS, runReport, type ReportKey, type ReportTable } from "@/lib/db/queries/reports";
import { recordExport, signatureImage } from "@/lib/db/queries/shared";
import { CaseSheet, PaymentReceipt, Receipt, Tables, toPdf, Voucher, type Org, type PaperPerson, type Printed } from "@/lib/pdf/documents";
import { toXlsx } from "@/lib/export/xlsx";
import { LIST_EXPORTS } from "@/lib/export/lists";

// All exports: server-generated, permission-checked, redaction-aware and audited.
export const runtime = "nodejs";

const deny = (msg: string, status = 403) => new NextResponse(msg, { status, headers: { "Cache-Control": "no-store" } });
const file = (buf: Buffer, name: string, type: "pdf" | "xlsx", inline = type === "pdf") =>
  new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": type === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name.replace(/[^\w.-]/g, "-")}"`,
      "Cache-Control": "no-store, private",
    },
  });

async function org(): Promise<Org> {
  const s = await getSettings(["org.name", "org.address", "org.phone", "org.email", "org.registrationNo", "org.80gNo"]);
  return { name: s["org.name"], address: s["org.address"], phone: s["org.phone"], email: s["org.email"], registrationNo: s["org.registrationNo"], eightyGNo: s["org.80gNo"] };
}
const printed = (ctx: ViewContext, reference: string): Printed => ({ reference, by: ctx.name, at: fmtDateTime(new Date()) });

/** A person block for the paper-style case sheet. Redacted people only ever carry code, band and status. */
function paperPerson(p: PersonView): PaperPerson {
  const gender = p.gender ? GENDER[p.gender] : "";
  if (p.isRedacted) {
    const h = "Hidden";
    return { name: `Hidden — meeting mode (${p.personCode})`, father: h, spouseLabel: spouseLabel(p.gender), spouse: h, address: h, marital: maritalLabel(p.maritalStatus, p.gender), age: p.ageBand ?? "", gender, religion: h, occupation: h, mobile: h };
  }
  return {
    name: p.fullName, father: p.fatherName ?? "", spouseLabel: spouseLabel(p.gender), spouse: p.husbandName ?? "",
    address: addressText(p.addressLine, p.areaName, p.city, p.pincode), marital: maritalLabel(p.maritalStatus, p.gender),
    age: p.age != null ? String(p.age) : "", gender, religion: p.religion ?? "", occupation: p.occupation ?? "", mobile: p.mobile ?? "",
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  // Exports write audit rows, so refuse cross-site GETs (CSRF). Absent header = old browser / curl.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return deny("Open this from the app.", 403);
  let ctx: ViewContext;
  try {
    ctx = await requireViewContext();
  } catch {
    return deny("Sign in again to export.", 401);
  }
  const { report } = await params;
  const url = new URL(req.url);
  const q = (k: string) => url.searchParams.get(k);
  const id = q("id") ?? "";

  switch (report) {
    case "case-sheet": {
      if (!can(ctx, "applications.read") || !can(ctx, "reports.export")) return deny("Not available to your role.");
      const a = await getApplication(ctx, id);
      if (!a) return deny("Not found.", 404);
      const m = a.masked;
      const caseNo = a.status === "DRAFT" ? "Not numbered yet" : a.caseNo;
      const buf = await toPdf(
        <CaseSheet
          org={await org()}
          printed={printed(ctx, caseNo)}
          d={{
            caseNo, status: STATUS_LABEL[a.status], date: fmtDate(a.applicationDate),
            applicant: paperPerson(a.applicant),
            patient: a.patientIsApplicant ? null : paperPerson(a.patient),
            relation: RELATION[a.relation], dependent: a.dependentCount != null ? String(a.dependentCount) : "",
            // Introducer and doctor are often names, so they are absent when masked.
            introducedBy: m ? "Hidden" : a.introducedByName ?? "", doctor: m ? "Hidden" : a.attendingDoctor ?? "",
            problem: a.disease ? `${a.disease.name} (${a.disease.categoryName})` : a.majorProblem ?? "",
            approxExpense: a.approxExpensePaise != null ? formatINR(a.approxExpensePaise) : "",
            approved: a.approvedAmountPaise != null ? formatINR(a.approvedAmountPaise) : "",
            monthlyIncome: a.eligibility.monthlyIncomePaise != null ? formatINR(a.eligibility.monthlyIncomePaise) : "",
            familyIncome: a.eligibility.familyIncomePaise != null ? formatINR(a.eligibility.familyIncomePaise) : "",
            hospital: a.hospital ? `${a.hospital.name}${a.hospital.city ? `, ${a.hospital.city}` : ""}` : "",
            signature: await signatureImage(ctx, a.id),
            payments: a.payments.map((p) => ({
              cheque: p.chequeNo ?? p.referenceNo ?? "", amount: formatINR(p.amountPaise), bank: p.bankName ?? "", date: fmtDate(p.paymentDate),
              mode: PAYMENT_MODE[p.mode], towards: TOWARDS[p.towards], hospital: p.hospitalName ?? p.payeeName ?? "",
              remark: [`${p.voucherNo} · ${PAYMENT_STATUS[p.status]}`, p.remark].filter(Boolean).join(" · "),
            })),
          }}
        />,
      );
      await recordExport(ctx, { what: `application ${a.caseNo}`, entityId: a.id, filters: {}, rows: 1, redacted: m });
      return file(buf, `${a.status === "DRAFT" ? "draft" : a.caseNo}-application.pdf`, "pdf");
    }

    case "voucher": {
      if (!can(ctx, "payments.read") || !can(ctx, "reports.export")) return deny("Not available to your role.");
      const p = await getPayment(ctx, id);
      if (!p) return deny("Not found.", 404);
      const abs = p.amountPaise < 0n ? -p.amountPaise : p.amountPaise;
      const buf = await toPdf(
        <Voucher
          org={await org()}
          printed={printed(ctx, p.voucherNo)}
          d={{
            voucherNo: p.voucherNo, caseNo: p.caseNo, amount: formatINR(p.amountPaise), words: amountInWords(abs), reversal: p.isReversal, signature: await signatureImage(ctx, p.applicationId),
            fields: [
              ["Cheque", p.chequeNo ?? ""], ["INR", formatINR(p.amountPaise)], ["Bank", p.bankName ?? ""], ["Payment date", fmtDate(p.paymentDate)],
              ["Mode of transfer", PAYMENT_MODE[p.mode]], ["Towards", TOWARDS[p.towards]], ["Name of the hospital", p.hospitalName ?? ""],
              ["Payee", p.payeeType === "HOSPITAL" ? "Hospital" : `${PAYEE_TYPE[p.payeeType] ?? p.payeeType}${p.payeeName ? ` — ${p.payeeName}` : ""}`],
              ["Reference / UTR", p.referenceNo ?? ""], ["Status", PAYMENT_STATUS[p.status]], ["Fund", p.fundName], ["Remark", p.remark ?? ""],
            ],
          }}
        />,
      );
      await recordExport(ctx, { what: `voucher ${p.voucherNo}`, entityId: p.id, filters: {}, rows: 1, redacted: ctx.meetingMode });
      return file(buf, `${p.voucherNo}.pdf`, "pdf");
    }

    case "payment-receipt": {
      if (!can(ctx, "payments.read") || !can(ctx, "reports.export")) return deny("Not available to your role.");
      const p = await getPayment(ctx, id);
      if (!p) return deny("Not found.", 404);
      if (p.isReversal || p.reversed || p.status === "CANCELLED" || p.status === "BOUNCED") return deny("This payment was cancelled, bounced or reversed, so there is no receipt for it.", 409);
      const cheque = p.mode === "CHEQUE" || p.mode === "DD";
      const paidTo = p.payeeType === "HOSPITAL"
        ? [p.hospitalName, p.hospitalCity].filter(Boolean).join(", ")
        : p.payeeName ?? "The applicant";
      const buf = await toPdf(
        <PaymentReceipt
          org={await org()}
          printed={printed(ctx, p.voucherNo)}
          d={{
            voucherNo: p.voucherNo, date: fmtDate(p.paymentDate), paidTo, amount: formatINR(p.amountPaise), words: amountInWords(p.amountPaise),
            mode: PAYMENT_MODE[p.mode],
            reference: cheque ? { label: "Cheque no", value: p.chequeNo ?? "" } : { label: "UTR / reference no", value: p.referenceNo ?? "" },
            fromBank: p.bankName ?? "", caseNo: p.caseNo, patient: p.patient.displayName, towards: TOWARDS[p.towards],
            signature: await signatureImage(ctx, p.applicationId),
          }}
        />,
      );
      await recordExport(ctx, { what: `payment receipt ${p.voucherNo}`, entityId: p.id, filters: {}, rows: 1, redacted: ctx.meetingMode });
      return file(buf, `${p.voucherNo}-receipt.pdf`, "pdf");
    }
    case "receipt": {
      if (!can(ctx, "donations.read") || !can(ctx, "reports.export")) return deny("Not available to your role.");
      const d = await getDonation(ctx, id);
      if (!d) return deny("Not found.", 404);
      const buf = await toPdf(
        <Receipt
          org={await org()}
          printed={printed(ctx, d.receiptNo)}
          d={{
            receiptNo: d.receiptNo, date: fmtDate(d.donationDate), donor: d.donor.name, address: addressText(d.donor.addressLine, d.donor.city),
            pan: d.donor.panLast4 ?? "", amount: formatINR(d.amountPaise), words: amountInWords(d.amountPaise), fund: d.fundName, mode: PAYMENT_MODE[d.mode],
            reference: d.chequeNo ?? d.referenceNo ?? "", cancelled: !!d.cancelledAt, book: bookRef(d),
          }}
        />,
      );
      await recordExport(ctx, { what: `receipt ${d.receiptNo}`, entityId: d.id, filters: {}, rows: 1, redacted: d.donor.name === "Anonymous donor" || d.donor.name === "Donor" });
      return file(buf, `${d.receiptNo}.pdf`, "pdf");
    }

    case "donor-statement": {
      if (!can(ctx, "donations.read") || !can(ctx, "reports.export")) return deny("Not available to your role.");
      const d = await getDonor(ctx, id);
      if (!d) return deny("Not found.", 404);
      const fy = isFiscalYear(q("fy")) ? q("fy")! : ctx.fy;
      const { start, end } = await fyBounds(fy);
      const rows = d.donations.filter((x) => !x.cancelled && x.donationDate >= start && x.donationDate < end);
      const total = rows.reduce((s, x) => s + x.amountPaise, 0n);
      const buf = await toPdf(
        <Tables
          org={await org()}
          printed={printed(ctx, d.donor.donorCode)}
          title="Annual donation statement"
          subtitle={`${d.donor.name} · ${d.donor.donorCode} · FY ${fy}`}
          landscape={false}
          tables={[{
            title: `Donations received from ${d.donor.name}, FY ${fy}`,
            columns: [{ label: "Receipt" }, { label: "Date" }, { label: "Fund" }, { label: "Mode" }, { label: "Amount", align: "right" }],
            rows: rows.map((x) => [x.receiptNo, fmtDate(x.donationDate), x.fundName, PAYMENT_MODE[x.mode], formatINR(x.amountPaise)]),
            totals: ["Total", "", "", "", formatINR(total)],
            note: `${amountInWords(total)}. With thanks from the trustees.`,
          }]}
        />,
      );
      await recordExport(ctx, { what: `donor statement ${d.donor.donorCode} FY ${fy}`, entityId: d.donor.id, filters: { fy }, rows: rows.length, redacted: false });
      return file(buf, `${d.donor.donorCode}-statement-${fy}.pdf`, "pdf");
    }

    case "audit": {
      if (!can(ctx, "audit.export")) return deny("Only the super admin can export the audit log.");
      const r = await listAudit(ctx, { page: 1 });
      const all = [];
      for (let page = 1; page <= Math.ceil(r.total / 50) && page <= 400; page++) all.push(...(await listAudit(ctx, { page })).rows);
      const table: ReportTable = {
        title: "Audit log",
        columns: [{ key: "at", label: "When" }, { key: "actor", label: "Who" }, { key: "action", label: "Action" }, { key: "entity", label: "Entity" }, { key: "summary", label: "Summary" }, { key: "reason", label: "Reason" }, { key: "ip", label: "IP" }],
        rows: all.map((x) => ({ at: fmtDateTime(x.createdAt), actor: x.actor, action: AUDIT_ACTION[x.action], entity: x.entity, summary: x.summary ?? "", reason: x.reason ?? "", ip: x.ipAddress ?? "" })),
      };
      const buf = await toXlsx([table], { org: (await org()).name, printedBy: ctx.name, printedAt: fmtDateTime(new Date()) });
      await recordExport(ctx, { what: "audit log", entityId: "audit", filters: {}, rows: all.length, redacted: ctx.meetingMode });
      return file(buf, `audit-log-${new Date().toISOString().slice(0, 10)}.xlsx`, "xlsx");
    }
  }

  // ── list and detail pages: same filters as the page
  if (report === "list") {
    const load = LIST_EXPORTS[q("name") ?? ""];
    if (!load) return deny("Unknown export.", 404);
    const def = await load();
    if (!can(ctx, def.cap) || !can(ctx, "reports.export")) return deny("Your role cannot export this list.");
    const out = await def.run(ctx, url.searchParams);
    if (!out) return deny("Not found.", 404);
    const rows = out.tables.reduce((s, t) => s + t.rows.length, 0);
    const o = await org();
    const format = q("format") === "xlsx" ? "xlsx" : "pdf";
    const buf = format === "xlsx"
      ? await toXlsx(out.tables, { org: o.name, printedBy: ctx.name, printedAt: fmtDateTime(new Date()) })
      : await toPdf(
          <Tables
            org={o}
            printed={printed(ctx, out.title)}
            title={out.title}
            subtitle={out.subtitle}
            tables={out.tables.map((t) => ({
              title: t.title,
              note: t.note,
              columns: t.columns.map((c) => ({ label: c.label, align: c.align })),
              rows: t.rows.map((r) => t.columns.map((c) => cellText(r[c.key], c.money))),
              totals: t.totals ? t.columns.map((c) => cellText(t.totals![c.key] ?? null, c.money)) : undefined,
            }))}
          />,
        );
    const filters = Object.fromEntries([...url.searchParams].filter(([k]) => k !== "format"));
    await recordExport(ctx, { what: `${out.title} (${format.toUpperCase()})`, entityId: q("name")!, filters, rows, redacted: out.redacted });
    return file(buf, `${out.title}.${format}`, format, format === "pdf");
  }

  // ── the eight reports
  if (!(report in REPORTS)) return deny("Unknown export.", 404);
  const key = report as ReportKey;
  if (!canViewReport(ctx, key) || !can(ctx, "reports.export")) return deny("Your role can view reports but not export them.");
  const fy = isFiscalYear(q("fy")) ? q("fy")! : ctx.fy;
  const from = q("from");
  const to = q("to");
  const period = from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)
    ? { from: fromDateInput(from), to: new Date(fromDateInput(to).getTime() + 864e5), label: `${from} to ${to}` }
    : await fyPeriod(fy);
  const wantUnredacted = q("unredacted") === "1";
  if (wantUnredacted && !can(ctx, "reports.exportUnredacted")) return deny("Only the super admin can export an unredacted beneficiary list.");
  const result = await runReport(ctx, key, period, { unredacted: wantUnredacted });
  const rows = result.tables.reduce((s, t) => s + t.rows.length, 0);
  const o = await org();
  const format = q("format") === "xlsx" ? "xlsx" : "pdf";
  const buf = format === "xlsx"
    ? await toXlsx(result.tables, { org: o.name, printedBy: ctx.name, printedAt: fmtDateTime(new Date()) })
    : await toPdf(
        <Tables
          org={o}
          printed={printed(ctx, `${REPORTS[key].label} · ${period.label}`)}
          title={REPORTS[key].label}
          subtitle={period.label}
          tables={result.tables.map((t) => ({
            title: t.title,
            note: t.note,
            columns: t.columns.map((c) => ({ label: c.label, align: c.align })),
            rows: t.rows.map((r) => t.columns.map((c) => cellText(r[c.key], c.money))),
            totals: t.totals ? t.columns.map((c) => cellText(t.totals![c.key] ?? null, c.money)) : undefined,
          }))}
        />,
      );
  await recordExport(ctx, { what: `${REPORTS[key].label} (${format.toUpperCase()})`, entityId: key, filters: { fy, from, to }, rows, redacted: result.redacted });
  return file(buf, `${key}-${period.label.replace(/\s+/g, "-")}.${format}`, format, false);
}
