import { PillTabs } from "@/components/app/bits";

export function DonationTabs({ active, showFunds }: { active: "entries" | "donors"; showFunds: boolean }) {
  return (
    <PillTabs
      label="Donations"
      active={active === "entries" ? "/donations" : "/donations/donors"}
      tabs={[{ label: "Entries", href: "/donations" }, { label: "Donors", href: "/donations/donors" }, ...(showFunds ? [{ label: "Funds", href: "/funds" }] : [])]}
    />
  );
}
