import Link from "next/link";

export function DonationTabs({ active, showFunds }: { active: "entries" | "donors"; showFunds: boolean }) {
  const tabs = [
    { id: "entries", label: "Entries", href: "/donations" },
    { id: "donors", label: "Donors", href: "/donations/donors" },
    ...(showFunds ? [{ id: "funds", label: "Funds", href: "/funds" }] : []),
  ];
  return (
    <nav aria-label="Donations" className="mb-[22px] flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-sheet p-1 shadow-sheet">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} aria-current={active === t.id ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-ui font-bold whitespace-nowrap ${active === t.id ? "bg-navy-700 text-white" : "text-slate-body hover:bg-navy-50 hover:text-navy-900"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
