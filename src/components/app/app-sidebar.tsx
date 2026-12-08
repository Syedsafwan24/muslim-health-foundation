"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3, Banknote, Building2, ChevronDown, ClipboardList, FileText, HandCoins, KeyRound, LayoutDashboard, LogOut, Receipt,
  Settings, Stethoscope, UserRound, Users, Vault, History,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, SidebarSeparator, useSidebar,
} from "@/components/ui/sidebar";
import { signOutAction } from "@/app/(app)/prefs-actions";
import { MhfLogo } from "./mhf-logo";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number };
export type NavGroup = { label?: string; items: NavItem[] };

const ICONS = {
  dashboard: LayoutDashboard, applications: ClipboardList, patients: UserRound, applicants: Users, payments: Banknote,
  donations: HandCoins, expenses: Receipt, funds: Vault, hospitals: Building2, diseases: Stethoscope,
  reports: BarChart3, settings: Settings, file: FileText, password: KeyRound, activity: History,
};

export function AppSidebar({ groups, footer, user }: { groups: NavGroup[]; footer: NavItem[]; user: { name: string; role: string } }) {
  const pathname = usePathname();
  const { setOpen } = useSidebar();
  // On a 10" tablet the full sidebar takes a third of the screen: start collapsed to icons.
  useEffect(() => {
    if (window.innerWidth < 1024) setOpen(false);
  }, [setOpen]);
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // When the menu is taller than the screen, say so: a "More below" hint that scrolls to the rest.
  const contentRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => { el.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, []);
  const renderItem = (it: NavItem) => {
    const Icon = ICONS[it.icon];
    return (
      <SidebarMenuItem key={it.href}>
        <SidebarMenuButton asChild isActive={active(it.href)} tooltip={it.label} className="h-11 rounded-[14px] px-3 text-navy-100 hover:bg-white/10 hover:text-white data-[active=true]:bg-white data-[active=true]:font-semibold data-[active=true]:text-navy-700 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0! group-data-[collapsible=icon]:[&>span]:hidden">
          <Link href={it.href}>
            <Icon aria-hidden />
            <span>{it.label}</span>
          </Link>
        </SidebarMenuButton>
        {!!it.badge && <SidebarMenuBadge className="top-2.5! right-2 rounded-full bg-pending-bg px-2 tabular-nums text-navy-900 peer-data-[active=true]/menu-button:bg-navy-700 peer-data-[active=true]/menu-button:text-white!">{it.badge}</SidebarMenuBadge>}
      </SidebarMenuItem>
    );
  };
  return (
    <Sidebar collapsible="icon" variant="floating">
      <SidebarHeader className="h-20 justify-center px-3">
        <Link href="/dashboard" className="flex items-center gap-3 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <MhfLogo inverse className="size-11 shrink-0" />
          <span className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-ui font-semibold text-white">Muslim Health Foundation<sup aria-label="registered">®</sup></span>
            <span className="text-caption text-white/60">Bhatkal</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent ref={contentRef} className="gap-0">
        {groups.map((g, i) => (
          <SidebarGroup key={g.label ?? i} className="py-1">
            {g.label && <SidebarGroupLabel className="h-7 px-3 text-caption text-navy-200">{g.label}</SidebarGroupLabel>}
            <SidebarMenu>{g.items.map(renderItem)}</SidebarMenu>
          </SidebarGroup>
        ))}
        {more && (
          <div className="sticky bottom-0 mt-auto flex justify-center bg-gradient-to-t from-sidebar via-sidebar/90 to-transparent pb-2 pt-6">
            <button
              type="button"
              onClick={() => contentRef.current?.scrollBy({ top: 240, behavior: "smooth" })}
              className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-caption text-white hover:bg-white/25 group-data-[collapsible=icon]:px-1.5"
            >
              <span className="group-data-[collapsible=icon]:hidden">More below</span>
              <ChevronDown aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarSeparator />
        <SidebarMenu>{footer.map(renderItem)}</SidebarMenu>
        <div className="flex items-center gap-2 rounded-[18px] bg-white/10 p-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
          <span title={`${user.name} · ${user.role}`} className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-white text-label font-bold text-navy-700">
            {user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </span>
          <span className="min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-ui text-white">{user.name}</span>
            <span className="block truncate text-caption text-white/60">{user.role}</span>
          </span>
          <Link href="/account/password" className="grid size-9 place-items-center rounded-control text-white/80 hover:bg-white/10" aria-label="Change password" title="Change password">
            <KeyRound aria-hidden className="size-4" />
          </Link>
          <form action={signOutAction}>
            <button type="submit" className="grid size-9 place-items-center rounded-control text-white/80 hover:bg-white/10" aria-label="Sign out" title="Sign out">
              <LogOut aria-hidden className="size-4" />
            </button>
          </form>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
