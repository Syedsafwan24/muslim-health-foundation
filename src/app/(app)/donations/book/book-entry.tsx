"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown } from "lucide-react";
import type { PaymentMode } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { FormField, inputClass, MoneyInput } from "@/components/app/inputs";
import { PhoneInput } from "@/components/app/phone-input";
import { SheetPanel } from "@/components/app/bits";
import { count, options, PAYMENT_MODE } from "@/lib/labels";
import { formatINR } from "@/lib/money";
import { bookRowSchema } from "@/lib/validators";
import { cn } from "@/lib/utils";
import { saveReceiptBook } from "../actions";

type Opt = { id: string; name: string };
type Bank = { id: string; label: string; isOwnAccount: boolean };
type Row = { page: number; name: string; asNew: boolean; amount: bigint | null; phone: string; date: string; fundId: string; mode: PaymentMode; bankId: string; reference: string };
type Done = { id: string; receiptNo: string; page: number; amountPaise: bigint; donorName: string };
type Errors = Partial<Record<string, string>>;

const filled = (r: Row) => !!r.name.trim() || r.amount != null;
const COLS = "lg:grid-cols-[3.5rem_minmax(0,1fr)_8.5rem_15rem_9.5rem_9rem]";
const selectClass = cn(inputClass, "px-2.5");

export function BookEntry({ bookNo, from, to, today, done, donors, funds, banks }: {
  bookNo: string | null; from: number; to: number; today: string; done: Done[];
  donors: { id: string; label: string; hint?: string }[]; funds: Opt[]; banks: Bank[];
}) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [common, setCommon] = useState({
    date: today, fundId: funds.length === 1 ? funds[0].id : "", mode: "CASH" as PaymentMode, bankId: banks.find((b) => b.isOwnAccount)?.id ?? "",
  });
  const [rows, setRows] = useState<Row[]>(() => {
    const entered = new Set(done.map((d) => d.page));
    return Array.from({ length: to - from + 1 }, (_, i) => from + i)
      .filter((p) => !entered.has(p))
      .map((page) => ({ page, name: "", asNew: false, amount: null, phone: "", reference: "", ...common }));
  });
  const [errors, setErrors] = useState<Record<number, Errors>>({});
  const saveRef = useRef<HTMLButtonElement>(null);

  // Names offered while typing. Two donors with one name are told apart by their code.
  const { known, names } = useMemo(() => {
    const times = new Map<string, number>();
    for (const d of donors) times.set(d.label.toLowerCase(), (times.get(d.label.toLowerCase()) ?? 0) + 1);
    const known = new Map<string, { id: string; code: string }>();
    const names = donors.map((d) => {
      const label = times.get(d.label.toLowerCase())! > 1 ? `${d.label} (${d.hint})` : d.label;
      known.set(label.toLowerCase(), { id: d.id, code: d.hint ?? "" });
      return label;
    });
    return { known, names };
  }, [donors]);

  const edit = useCallback((page: number, patch: Partial<Row>) => {
    setRows((all) => all.map((r) => r.page === page ? { ...r, ...patch }
      // A book runs in date order, so a new date also applies to the empty pages after it.
      : patch.date && r.page > page && !filled(r) ? { ...r, date: patch.date } : r));
    setErrors((e) => (e[page] ? { ...e, [page]: {} } : e));
  }, []);
  /** A change at the top reaches every page that still has the old value. */
  const editCommon = <K extends keyof typeof common>(k: K, v: (typeof common)[K]) => {
    setRows((all) => all.map((r) => ((r[k] as string) === common[k] ? { ...r, [k]: v } : r)));
    setCommon((c) => ({ ...c, [k]: v }));
    setErrors({});
  };

  const entered = rows.filter(filled);
  const total = entered.reduce((s, r) => s + (r.amount ?? 0n), 0n);
  const before = done.reduce((s, d) => s + d.amountPaise, 0n);

  // Do not lose typed pages to a stray click or a closed tab.
  const unsaved = entered.length > 0 && !saving;
  useEffect(() => {
    if (!unsaved) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a || a.getAttribute("target") === "_blank" || window.confirm("These pages are not saved yet. Leave without saving?")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", leave); document.removeEventListener("click", click, true); };
  }, [unsaved]);

  /** Enter moves name → amount → next page's name, so a whole book can be typed without the mouse. */
  const onEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const stops = [...document.querySelectorAll<HTMLElement>("[data-book-nav]")];
    const next = stops[stops.indexOf(e.currentTarget) + 1];
    (next ?? saveRef.current)?.focus();
    next?.scrollIntoView({ block: "center" });
  }, []);

  const save = () => start(async () => {
    const bad: Record<number, Errors> = {};
    const out = entered.map((r) => {
      const donor = r.asNew ? undefined : known.get(r.name.trim().toLowerCase());
      const cash = r.mode === "CASH";
      const row = {
        page: r.page, donorId: donor?.id ?? null, donorName: donor ? null : r.name, phone: donor ? null : r.phone, amountPaise: r.amount ?? 0n,
        donationDate: r.date, fundId: r.fundId, mode: r.mode, bankId: cash ? null : r.bankId, reference: cash ? null : r.reference,
      };
      const ok = bookRowSchema.safeParse(row);
      if (!ok.success) bad[r.page] = Object.fromEntries(ok.error.issues.map((i) => [String(i.path[0]), i.message]));
      return row;
    });
    setErrors(bad);
    const pages = Object.keys(bad).map(Number).sort((a, b) => a - b);
    if (pages.length) {
      toast.error(`Check page ${pages[0]}${pages.length > 1 ? " and the other pages marked in red" : ""}.`);
      document.getElementById(`page-${pages[0]}`)?.scrollIntoView({ block: "center" });
      return;
    }
    const r = await saveReceiptBook({ bookNo, rows: out });
    if (!r.ok) return void toast.error(r.error);
    toast.success(`${count(r.data.saved, "donation")} saved, ${formatINR(r.data.totalPaise)}${r.data.newDonors ? `. ${count(r.data.newDonors, "new donor")} added` : ""}`);
    router.refresh();
  });

  if (!funds.length) return <p className="rounded-sheet bg-pending-bg px-5 py-4 text-ui">There is no active fund. Add one under Funds first.</p>;
  const donePages = new Map(done.map((d) => [d.page, d]));
  const open = new Map(rows.map((r) => [r.page, r]));
  return (
    <>
      <SheetPanel title="Same for every page" className="mb-[22px]">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="c-date" label="Date on the receipts"><input id="c-date" type="date" className={inputClass} value={common.date} onChange={(e) => e.target.value && editCommon("date", e.target.value)} /></FormField>
          <FormField id="c-fund" label="Fund" required><FundSelect id="c-fund" funds={funds} value={common.fundId} onChange={(v) => editCommon("fundId", v)} /></FormField>
          <FormField id="c-mode" label="Paid by"><ModeSelect id="c-mode" value={common.mode} onChange={(v) => editCommon("mode", v)} /></FormField>
          {common.mode !== "CASH" && <FormField id="c-bank" label="Into which bank account?"><BankSelect id="c-bank" banks={banks} value={common.bankId} onChange={(v) => editCommon("bankId", v)} /></FormField>}
        </div>
        <p className="mt-3 text-ui text-slate-body">If one page is different, change it on that page.</p>
      </SheetPanel>

      <datalist id="book-donors">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <section className="rounded-sheet bg-sheet p-4 shadow-sheet sm:p-5" aria-label={`${bookNo ? `Book ${bookNo}, ` : ""}pages ${from} to ${to}`}>
        <div aria-hidden className={cn("hidden gap-2 border-b border-rule pb-2 text-caption font-bold text-slate-body lg:grid", COLS)}>
          <span>Page</span><span>Donor name</span><span>Amount</span><span>Mobile, optional</span><span>Date</span><span>Fund, paid by</span>
        </div>
        <ol>
          {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((page) => {
            const d = donePages.get(page);
            if (d) return <DoneLine key={page} d={d} />;
            const r = open.get(page)!;
            return <PageLine key={page} r={r} donor={known.get(r.name.trim().toLowerCase())} errors={errors[page]} funds={funds} banks={banks} edit={edit} onEnter={onEnter} />;
          })}
        </ol>
      </section>

      <div className="sticky bottom-0 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-t-sheet bg-sheet px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-sheet">
        <p className="text-ui" aria-live="polite">
          <strong className="font-display text-h3 font-extrabold tabular-nums">{formatINR(total)}</strong>{" "}
          <span className="text-slate-body">on {count(entered.length, "page")} to save. Empty pages are skipped.{done.length > 0 && <> With the {count(done.length, "page")} already entered: {formatINR(total + before)}.</>}</span>
        </p>
        <Button ref={saveRef} type="button" disabled={saving || !entered.length} onClick={save} className="max-sm:w-full">{saving ? "Saving…" : entered.length ? `Save ${count(entered.length, "page")}` : "Save pages"}</Button>
      </div>
    </>
  );
}

// Native selects: a hundred rows of the custom dropdown would make typing slow.
const FundSelect = ({ id, funds, value, onChange }: { id: string; funds: Opt[]; value: string; onChange: (v: string) => void }) => (
  <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="" disabled>Choose the fund</option>
    {funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
  </select>
);
const ModeSelect = ({ id, value, onChange }: { id: string; value: PaymentMode; onChange: (v: PaymentMode) => void }) => (
  <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value as PaymentMode)}>
    {options(PAYMENT_MODE).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);
const BankSelect = ({ id, banks, value, onChange }: { id: string; banks: Bank[]; value: string; onChange: (v: string) => void }) => (
  <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Not chosen</option>
    {banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
  </select>
);

function DoneLine({ d }: { d: Done }) {
  return (
    <li className={cn("grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-rule py-3 text-ui", COLS)}>
      <span className="font-display font-extrabold tabular-nums text-slate-body">{d.page}</span>
      <span className="min-w-0 truncate">{d.donorName}</span>
      <span className="font-semibold tabular-nums">{formatINR(d.amountPaise)}</span>
      <span className="col-span-3 text-approved">
        <Check aria-hidden className="mr-1.5 inline size-4" />Already entered, receipt <Link href={`/donations/${d.id}`} className="font-semibold whitespace-nowrap underline underline-offset-2">{d.receiptNo}</Link>
      </span>
    </li>
  );
}

const PageLine = memo(function PageLine({ r, donor, errors: e, funds, banks, edit, onEnter }: {
  r: Row; donor?: { id: string; code: string }; errors?: Errors; funds: Opt[]; banks: Bank[];
  edit: (page: number, patch: Partial<Row>) => void; onEnter: (e: React.KeyboardEvent<HTMLElement>) => void;
}) {
  const [more, setMore] = useState(false);
  const id = (k: string) => `p${r.page}-${k}`;
  const isNew = !donor || r.asNew;
  const open = more || !!e?.fundId || !!e?.reference;
  const label = "mb-1 block text-caption font-bold text-navy-900 lg:sr-only";
  const onPage = <span className="sr-only">, page {r.page}</span>;
  const message = Object.values(e ?? {}).filter(Boolean).join(". ");
  const link = "text-info underline underline-offset-2";
  return (
    <li id={`page-${r.page}`} className={cn("border-b border-rule py-3", message && "-mx-2 rounded-control bg-rejected-bg px-2")}>
      <div className={cn("grid grid-cols-2 items-start gap-2", COLS)}>
        <span className="col-span-2 font-display text-ui font-extrabold tabular-nums lg:col-span-1 lg:pt-3"><span className="lg:sr-only">Page </span>{r.page}</span>
        <div className="col-span-2 lg:col-span-1">
          <label htmlFor={id("name")} className={label}>Donor name{onPage}</label>
          <input id={id("name")} list="book-donors" autoComplete="off" data-book-nav="" className={inputClass} value={r.name} aria-invalid={!!e?.donorName || undefined} onKeyDown={onEnter}
            onChange={(ev) => edit(r.page, { name: ev.target.value, asNew: false })} />
          {!!r.name.trim() && (
            <p className="mt-1 text-caption text-slate-body">
              {!isNew
                ? <>Known donor {donor.code}. <button type="button" className={link} onClick={() => edit(r.page, { asNew: true })}>A different person?</button></>
                : <>New donor{donor && <>. <button type="button" className={link} onClick={() => edit(r.page, { asNew: false, phone: "" })}>Use {donor.code}</button></>}</>}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={id("amount")} className={label}>Amount{onPage}</label>
          <MoneyInput id={id("amount")} value={r.amount} invalid={!!e?.amountPaise} onChange={(v) => edit(r.page, { amount: v })} onKeyDown={onEnter} data-book-nav="" />
        </div>
        <div className="max-lg:order-1 max-lg:col-span-2">
          {isNew
            ? <><label htmlFor={id("phone")} className={label}>Mobile (WhatsApp), optional{onPage}</label><PhoneInput id={id("phone")} label={`Mobile, page ${r.page}`} value={r.phone} invalid={!!e?.phone} onChange={(v) => edit(r.page, { phone: v })} /></>
            : <p className="hidden pt-3 text-ui text-slate-body lg:block">On the donor&apos;s record</p>}
        </div>
        <div>
          <label htmlFor={id("date")} className={label}>Date{onPage}</label>
          <input id={id("date")} type="date" className={cn(inputClass, "px-2.5")} value={r.date} onChange={(ev) => ev.target.value && edit(r.page, { date: ev.target.value })} />
        </div>
        <button type="button" aria-expanded={open} aria-label={`Fund and how it was paid, page ${r.page}`} onClick={() => setMore((v) => !v)}
          className="flex min-h-12 items-center justify-between gap-1 rounded-control border border-rule px-3 text-left text-ui text-info hover:bg-navy-50 max-lg:order-2 max-lg:col-span-2">
          <span className="min-w-0 truncate">{funds.find((f) => f.id === r.fundId)?.name ?? "Choose fund"}, {PAYMENT_MODE[r.mode].toLowerCase()}</span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:pl-16">
          <FormField id={id("fund")} label="Fund"><FundSelect id={id("fund")} funds={funds} value={r.fundId} onChange={(v) => edit(r.page, { fundId: v })} /></FormField>
          <FormField id={id("mode")} label="Paid by"><ModeSelect id={id("mode")} value={r.mode} onChange={(v) => edit(r.page, { mode: v })} /></FormField>
          {r.mode !== "CASH" && (
            <>
              <FormField id={id("bank")} label="Into which bank account?"><BankSelect id={id("bank")} banks={banks} value={r.bankId} onChange={(v) => edit(r.page, { bankId: v })} /></FormField>
              <FormField id={id("ref")} label={r.mode === "CHEQUE" || r.mode === "DD" ? "Cheque no." : "Reference / UTR"}>
                <input id={id("ref")} maxLength={20} className={inputClass} value={r.reference} onChange={(ev) => edit(r.page, { reference: ev.target.value })} />
              </FormField>
            </>
          )}
        </div>
      )}
      {message && <p role="alert" className="mt-2 text-ui text-rejected">{message}.</p>}
    </li>
  );
});
