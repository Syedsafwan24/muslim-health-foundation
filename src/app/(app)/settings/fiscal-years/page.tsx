import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { fiscalYearOverview } from "@/lib/db/queries/fiscal-years";
import { fmtDate, toDateInput } from "@/lib/fy";
import { suggestNextYear } from "@/lib/fy/db";
import { Pill, SheetPanel } from "@/components/app/bits";
import { CloseYear, EditYearDates, ReopenYear, StartYear } from "./fiscal-year-forms";

export const metadata: Metadata = { title: "Fiscal years" };

export default async function FiscalYearsSettings() {
  const ctx = await requirePage("settings.read");
  const canWrite = can(ctx, "settings.write");
  const years = await fiscalYearOverview();
  const suggestion = await suggestNextYear();
  const th = "px-3 py-3 text-caption font-semibold whitespace-nowrap";
  // The last day shown is 31 March: endsOn is the next 1 April (exclusive).
  const lastDay = (d: Date) => fmtDate(new Date(d.getTime() - 864e5));
  const lastDayInput = (d: Date) => toDateInput(new Date(d.getTime() - 864e5));
  return (
    <SheetPanel title="Fiscal years" bodyClassName="p-0" action={canWrite ? <StartYear first={toDateInput(suggestion.start)} last={lastDayInput(suggestion.end)} /> : undefined}>
      <p className="px-5 py-3 text-ui text-slate-body">
        The super admin sets each fiscal year&apos;s first and last day. Cases, payments, donations and expenses are placed in the year their date falls in,
        and can only be recorded in a year that has been started and is not closed. Case, voucher, receipt and expense numbers restart with each year.
      </p>
      <div className="relative overflow-x-auto"><table className="table-soft w-full min-w-[640px] text-ui">
        <caption className="sr-only">Fiscal years</caption>
        <thead className="text-left text-slate-body">
          <tr>
            <th className={th}>Year</th><th className={th}>Status</th>
            <th className={`${th} text-right`}>Cases</th><th className={`${th} text-right`}>Payments</th><th className={`${th} text-right`}>Donations</th>
{canWrite && <th className={th}><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.code} className="border-b border-rule last:border-b-0">
              <td className="px-3 py-3 whitespace-nowrap">
                <div className="font-medium">FY {y.code}</div>
                <div className="mt-1 text-caption text-slate-body">{fmtDate(y.startsOn)} – {lastDay(y.endsOn)}</div>
              </td>
              <td className="min-w-40 px-3 py-3">
                {y.status === "OPEN" ? <Pill tone="approved">Open</Pill> : <Pill tone="slate">Closed</Pill>}
                {(y.drafts > 0 || y.unissued > 0) && (
                  <div className="mt-1 text-caption font-bold text-pending">
                    {[y.drafts && `${y.drafts} unfinished ${y.drafts === 1 ? "entry" : "entries"}`, y.unissued && `${y.unissued} receipt${y.unissued === 1 ? "" : "s"} not issued`].filter(Boolean).join(" · ")}
                  </div>
                )}
                <div className="mt-1 text-caption text-slate-body">
                  {y.status === "CLOSED" ? `Closed ${fmtDate(y.closedAt)}${y.closedBy ? ` by ${y.closedBy}` : ""}` : `Started ${fmtDate(y.openedAt)}${y.openedBy ? ` by ${y.openedBy}` : ""}`}
                </div>
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{y.cases}</td>
              <td className="px-3 py-3 text-right tabular-nums">{y.payments}</td>
              <td className="px-3 py-3 text-right tabular-nums">{y.donations}</td>
              {canWrite && (
                <td className="px-3 py-3 text-right whitespace-nowrap">
                  {y.status === "OPEN" ? (
                    <div className="flex flex-col items-end gap-2">
                      <EditYearDates code={y.code} first={toDateInput(y.startsOn)} last={lastDayInput(y.endsOn)} />
                      <CloseYear code={y.code} drafts={y.drafts} unissued={y.unissued} running={y.endsOn > new Date()} />
                    </div>
                  ) : <ReopenYear code={y.code} />}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table></div>
    </SheetPanel>
  );
}
