"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { inputClass } from "./inputs";
import { Select } from "./select";

export type Filter =
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[]; /** Shown when the URL has no value (no "All"). */ fallback?: string }
  | { name: string; label: string; type: "date" }
  | { name: string; label: string; type: "search"; placeholder?: string }
  | { name: string; label: string; type: "toggle" };

/** URL-synced filters. Every change resets to page 1. */
export function FilterBar({ filters, presets }: { filters: Filter[]; presets?: { label: string; query: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const search = filters.find((f) => f.type === "search");
  const [q, setQ] = useState(params.get(search?.name ?? "q") ?? "");

  const set = (name: string, value: string) => {
    const p = new URLSearchParams(params.toString());
    if (value) p.set(name, value);
    else p.delete(name);
    p.delete("page");
    router.push(`${pathname}?${p.toString()}`, { scroll: false });
  };

  // Debounce the search box.
  useEffect(() => {
    if (!search) return;
    const current = params.get(search.name) ?? "";
    if (q === current) return;
    const t = setTimeout(() => set(search.name, q.trim()), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = filters.some((f) => params.get(f.name));
  // On a phone the search box stays; the other filters fold behind one button.
  const [open, setOpen] = useState(false);
  const setCount = filters.filter((f) => f.type !== "search" && params.get(f.name)).length;
  const foldable = filters.some((f) => f.type !== "search");

  return (
    <section aria-label="Filters" className="mb-[22px] space-y-3 rounded-sheet bg-sheet px-4 py-4 shadow-sheet sm:px-[22px] sm:py-[18px]" data-print-hide>
      <div className="flex flex-wrap items-end gap-3.5">
        {filters.map((f) => {
          const id = `filter-${f.name}`;
          const value = params.get(f.name) ?? "";
          if (f.type === "search") {
            return (
              <div key={f.name} className="flex min-w-0 grow-[2] basis-80 flex-col gap-1.5 max-md:basis-40">
                <label htmlFor={id} className="text-caption font-bold text-navy-900">Search</label>
                <div className="relative">
                  <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-body" />
                  <input id={id} type="search" className={cn(inputClass, "pl-10")} placeholder={f.placeholder ?? f.label} value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
              </div>
            );
          }
          const fold = open ? "max-md:order-2" : "max-md:hidden";
          if (f.type === "toggle") {
            return (
              <label key={f.name} className={cn(fold, "inline-flex h-12 cursor-pointer items-center gap-2 rounded-control border border-rule bg-sheet px-3.5 text-ui")}>
                <input type="checkbox" checked={value === "1"} onChange={(e) => set(f.name, e.target.checked ? "1" : "")} />
                {f.label}
              </label>
            );
          }
          return (
            <div key={f.name} className={cn(fold, "flex min-w-0 grow basis-[130px] flex-col gap-1.5 max-md:basis-[calc(50%-0.5rem)] md:max-w-72")}>
              <label htmlFor={id} className="text-caption font-bold text-navy-900">{f.label}</label>
              {f.type === "select" ? (
                f.fallback
                  ? <Select id={id} className="w-full" value={value || f.fallback} onChange={(e) => set(f.name, e.target.value)} options={f.options} />
                  : <Select id={id} className="w-full" value={value} onChange={(e) => set(f.name, e.target.value)} options={f.options} placeholder="All" clearable />
              ) : (
                <input id={id} type="date" className={cn(inputClass, "w-full")} value={value} onChange={(e) => set(f.name, e.target.value)} />
              )}
            </div>
          );
        })}
        {foldable && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-sheet px-4 text-ui font-bold text-navy-900 shadow-control ring-1 ring-navy-100 max-md:order-1 md:hidden">
            <SlidersHorizontal aria-hidden className="size-4" /> {open ? "Hide filters" : "Filters"}{setCount > 0 && <span className="rounded-badge bg-navy-700 px-1.5 text-caption text-white tabular-nums">{setCount}</span>}
          </button>
        )}
        {active && (
          <button type="button" onClick={() => { setQ(""); router.push(pathname); }} className="inline-flex h-12 items-center gap-1 rounded-full px-3.5 text-label font-bold text-info hover:bg-info-bg max-md:order-3">
            <X aria-hidden className="size-4" /> Clear filters
          </button>
        )}
      </div>
      {presets && (
        <div className="flex flex-wrap items-center gap-2 text-label">
          <span className="text-slate-body">Saved views:</span>
          {presets.map((p) => {
            const current = `?${params.toString()}` === p.query || (!params.toString() && p.query === "");
            return (
              <Link key={p.label} href={`${pathname}${p.query}`} className={cn("inline-flex min-h-10 items-center rounded-full px-4 font-bold", current ? "bg-navy-700 text-white" : "bg-navy-50 text-navy-900 hover:bg-navy-100")} aria-current={current ? "page" : undefined}>
                {p.label}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
