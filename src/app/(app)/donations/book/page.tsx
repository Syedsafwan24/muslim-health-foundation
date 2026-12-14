import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/context";
import { bookPages, donorOptions, lastBookPage } from "@/lib/db/queries/donations";
import { activeFunds } from "@/lib/db/queries/funds";
import { masterOptions } from "@/lib/db/queries/admin";
import { toDateInput } from "@/lib/fy";
import { MAX_BOOK_PAGES } from "@/lib/validators";
import { readParams, type SearchParams } from "@/lib/params";
import { PageHeader, SheetPanel } from "@/components/app/bits";
import { FormField, TextInput } from "@/components/app/inputs";
import { Button } from "@/components/ui/button";
import { BookEntry } from "./book-entry";

export const metadata: Metadata = { title: "Enter receipt book" };

/** Fast entry after a collection round: pick the book and its pages, then type one line per page. */
export default async function ReceiptBookPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePage("donations.write");
  const p = await readParams(searchParams);
  const num = (k: string) => { const n = Number(p.str(k)); return Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : null; };
  const book = p.str("book")?.trim().slice(0, 20).toUpperCase() || null;
  const from = num("from");
  const to = num("to");
  const error = !from && !to ? null
    : !from || !to ? "Enter both page numbers."
    : to < from ? "The last page must be after the first page."
    : to - from + 1 > MAX_BOOK_PAGES ? `Enter up to ${MAX_BOOK_PAGES} pages at a time.`
    : null;
  const ready = !!from && !!to && !error;
  const [last, done, donors, funds, m] = await Promise.all([
    ready ? null : lastBookPage(),
    ready ? bookPages(ctx, book, from, to) : [],
    ready ? donorOptions(ctx) : [],
    ready ? activeFunds("donation") : [],
    ready ? masterOptions() : null,
  ]);
  return (
    <>
      <PageHeader back={{ href: "/donations", label: "Donations" }} title="Enter receipt book" meta="Many pages of the printed receipt book in one go" />
      <SheetPanel title="Which pages?" className="mb-[22px]">
        <form method="get" className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
          <FormField id="book" label="Book number" hint="On the cover. Leave empty if there is none" className="sm:max-lg:col-span-2"><TextInput id="book" name="book" maxLength={20} autoComplete="off" defaultValue={book ?? last?.bookNo ?? ""} /></FormField>
          <FormField id="from" label="From page" required><TextInput id="from" name="from" type="number" min={1} inputMode="numeric" required defaultValue={from ?? (last ? last.page + 1 : "")} /></FormField>
          <FormField id="to" label="To page" required error={error ?? undefined}><TextInput id="to" name="to" type="number" min={1} inputMode="numeric" required defaultValue={to ?? ""} invalid={!!error} /></FormField>
          <Button type="submit" variant={ready ? "outline" : "default"} className="lg:mt-[26px]">{ready ? "Change pages" : "Show these pages"}</Button>
        </form>
        {last && <p className="mt-4 text-ui text-slate-body">Last entered: {last.bookNo ? `book ${last.bookNo}, ` : ""}page {last.page}.</p>}
      </SheetPanel>
      {ready && m && (
        <BookEntry
          key={`${book}|${from}|${to}|${done.map((d) => d.id).join()}`}
          bookNo={book}
          from={from}
          to={to}
          today={toDateInput(new Date())}
          done={done}
          donors={donors}
          funds={funds.map((f) => ({ id: f.id, name: f.name }))}
          banks={m.banks}
        />
      )}
    </>
  );
}
