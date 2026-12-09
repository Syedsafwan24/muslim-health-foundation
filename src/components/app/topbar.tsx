"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, EyeOff, Menu, Search } from "lucide-react";
import { toast } from "sonner";
import { useSidebar } from "@/components/ui/sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { setFiscalYear } from "@/app/(app)/prefs-actions";
import { setMeetingMode } from "@/app/(app)/settings/actions";
import { CommandPalette } from "./command-palette";
import { Select } from "./select";
import { cn } from "@/lib/utils";

export type Notice = { label: string; count: number; href: string };

export function Topbar({
  fy, years, canToggleMeetingMode, globalMeetingMode, notices,
}: {
  fy: string;
  years: string[];
  canToggleMeetingMode: boolean;
  globalMeetingMode: boolean;
  notices: Notice[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const total = notices.reduce((s, n) => s + n.count, 0);
  const { toggleSidebar } = useSidebar();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Plain comparison: browser autofill fires keydown events whose key is undefined.
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="z-30 mb-4 flex items-center gap-1.5 sm:gap-3 xl:absolute xl:top-[22px] xl:right-8 xl:mb-0" data-print-hide>
      {/* Wide screens collapse the sidebar from its edge rail (or Ctrl+B); phones and tablets need the button. */}
      <button type="button" onClick={toggleSidebar} aria-label="Menu" className="grid size-11 shrink-0 place-items-center rounded-full bg-sheet text-navy-900 shadow-control hover:bg-navy-50 sm:size-12 xl:hidden">
        <Menu aria-hidden className="size-5" />
      </button>
      <label className="sr-only" htmlFor="fy-select">Fiscal year</label>
      <Select
        id="fy-select"
        value={fy}
        disabled={pending}
        onChange={(e) => start(async () => { await setFiscalYear(e.target.value); router.refresh(); })}
        className="h-11 w-auto rounded-full border-0 bg-sheet px-3 font-bold sm:h-12 sm:px-4 tabular-nums shadow-control xl:order-2"
        options={years.map((y) => ({ value: y, label: `FY ${y}` }))}
      />

      <button type="button" onClick={() => setPaletteOpen(true)} title="Search (Ctrl K)" className="ml-auto flex size-11 shrink-0 items-center justify-center gap-2.5 rounded-full bg-sheet text-left text-ui text-slate-body shadow-control hover:text-navy-900 sm:ml-0 sm:h-12 sm:w-auto sm:max-w-md sm:flex-1 sm:justify-start sm:px-[18px] xl:order-1 xl:w-[300px] xl:flex-none">
        <Search aria-hidden className="size-[18px] shrink-0" />
        <span className="truncate max-sm:sr-only">Search cases or people</span>
      </button>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      <div className="flex shrink-0 items-center gap-1.5 sm:ml-auto sm:gap-3 xl:order-3 xl:ml-0">
        {canToggleMeetingMode && (
          <label className={cn("flex h-11 items-center gap-1.5 rounded-full px-2 text-label sm:h-12 sm:gap-2 font-bold shadow-control sm:px-4", globalMeetingMode ? "bg-redacted-bg text-redacted" : "bg-sheet text-slate-body")}>
            <EyeOff aria-hidden className="size-4" />
            <span className="hidden md:inline">Hide names</span>
            <Switch
              checked={globalMeetingMode}
              disabled={pending}
              aria-label="Hide identities for everyone"
              onCheckedChange={(on) =>
                start(async () => {
                  const r = await setMeetingMode({ on });
                  if (r.ok) toast.success(on ? "Names hidden for everyone" : "Names shown again");
                  else toast.error(r.error);
                  router.refresh();
                })
              }
            />
          </label>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="relative grid size-11 place-items-center rounded-full bg-sheet sm:size-12 text-navy-900 shadow-control hover:bg-navy-50" aria-label={`Notifications: ${total}`}>
              <Bell aria-hidden className="size-5" />
              {total > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-rejected px-1 text-center font-display text-[12px] leading-5 font-bold text-white tabular-nums">{total > 99 ? "99+" : total}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="border-b border-rule px-4 py-3 text-h3">Needs attention</div>
            {notices.filter((n) => n.count > 0).length === 0 ? (
              <p className="px-4 py-6 text-ui text-slate-body">Nothing needs your attention right now.</p>
            ) : (
              <ul className="py-1">
                {notices.filter((n) => n.count > 0).map((n) => (
                  <li key={n.label}>
                    <Link href={n.href} className="flex items-center justify-between px-4 py-2.5 text-ui hover:bg-navy-50">
                      {n.label}
                      <span className="font-medium tabular-nums">{n.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </PopoverContent>
        </Popover>
      </div>
    </header>
  );
}

export function MeetingModeBanner({ reason }: { reason: "global" | "account" | "present" | "cases" }) {
  if (reason === "cases") {
    return (
      <div role="status" className="sticky top-0 z-40 flex items-center gap-2 bg-redacted px-4 py-2 text-label text-white" data-print-hide>
        <EyeOff aria-hidden className="size-4 shrink-0" />
        Applications, patients and applicants are hidden for this account.
      </div>
    );
  }
  const text = {
    global: "Names are hidden for everyone (Hide names is on).",
    account: "Identities are always hidden for this account.",
    present: "Identities are hidden in the present view.",
  }[reason];
  return (
    <div role="status" className="sticky top-0 z-40 flex items-center gap-2 bg-redacted px-4 py-2 text-label text-white" data-print-hide>
      <EyeOff aria-hidden className="size-4 shrink-0" />
      {text} Case numbers, person codes, medical and financial details stay visible.
    </div>
  );
}
