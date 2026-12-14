"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3, Banknote, Building2, ClipboardList, FileText, HandCoins, KeyRound, Landmark, LayoutDashboard, LogOut, Receipt,
  Settings, Stethoscope, UserRound, Users, Vault, History, X,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { signOutAction } from "@/app/(app)/prefs-actions";
import { MhfLogo } from "./mhf-logo";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number; badgeLabel?: string };
export type NavGroup = { label?: string; items: NavItem[] };

const ICONS = {
  dashboard: LayoutDashboard, applications: ClipboardList, patients: UserRound, applicants: Users, payments: Banknote,
  donations: HandCoins, expenses: Receipt, funds: Vault, banks: Landmark, hospitals: Building2, diseases: Stethoscope,
  reports: BarChart3, settings: Settings, file: FileText, password: KeyRound, activity: History,
};

export function AppSidebar({ groups, user }: { groups: NavGroup[]; user: { name: string; role: string } }) {
  const pathname = usePathname();
  const { setOpen, isMobile, setOpenMobile } = useSidebar();
  // On a 10" tablet the full sidebar takes a third of the screen: start collapsed to icons.
  useEffect(() => {
    if (window.innerWidth < 1024) setOpen(false);
  }, [setOpen]);
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const renderItem = (it: NavItem) => {
    const Icon = ICONS[it.icon];
    return (
      <SidebarMenuItem key={it.href}>
        <SidebarMenuButton asChild isActive={active(it.href)} tooltip={it.badge && it.badgeLabel ? `${it.label} · ${it.badgeLabel}` : it.label} className="h-11 gap-3 rounded-[14px] px-3.5 text-ui font-medium text-navy-100 hover:bg-white/10 hover:text-white data-[active=true]:bg-white data-[active=true]:font-bold data-[active=true]:text-navy-700 [&>svg]:size-5 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0! group-data-[collapsible=icon]:[&>span]:hidden">
          <Link href={it.href}>
            <Icon aria-hidden />
            <span>{it.label}</span>
          </Link>
        </SidebarMenuButton>
        {!!it.badge && <SidebarMenuBadge className="top-3! right-3 rounded-full bg-pending-chip px-2 font-display text-[13px] font-bold tabular-nums text-navy-900 peer-data-[active=true]/menu-button:bg-navy-700 peer-data-[active=true]/menu-button:text-white!" title={it.badgeLabel}><span aria-hidden>{it.badge}</span><span className="sr-only">{it.badgeLabel}</span></SidebarMenuBadge>}
      </SidebarMenuItem>
    );
  };
  return (
    <Sidebar collapsible="icon" variant="floating" className="group-data-[state=expanded]:p-4">
      <SidebarHeader className="relative px-3.5 pt-4 pb-1">
        {isMobile && (
          <button type="button" onClick={() => setOpenMobile(false)} aria-label="Close menu" className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <X aria-hidden className="size-5" />
          </button>
        )}
        <Link href="/dashboard" className="flex items-center gap-3 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <MhfLogo inverse className="size-[46px] shrink-0" />
          <span className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="font-display text-ui font-extrabold text-white">Muslim Health Foundation<sup aria-label="registered">®</sup></span>
            <span className="text-caption text-navy-200">Bhatkal</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1.5">
        {groups.map((g, i) => (
          <SidebarGroup key={g.label ?? i} className="py-0.5">
            {g.label && <SidebarGroupLabel className="h-auto px-3.5 pt-1.5 pb-0.5 text-[13px] leading-[18px] font-semibold text-navy-200">{g.label}</SidebarGroupLabel>}
            <SidebarMenu className="gap-0.5">{g.items.map(renderItem)}</SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="px-1.5 pb-3">
        <div className="flex items-center gap-2 rounded-[18px] bg-white/10 py-2 pr-2 pl-3.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
          <Link href="/account/password" title="My account · change password" className="min-w-0 flex-1 rounded-control leading-tight hover:underline group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-ui font-bold text-white">{user.name}</span>
            <span className="block truncate text-caption text-navy-200">{user.role}</span>
          </Link>
          <form action={signOutAction}>
            <button type="submit" title="Sign out" className="flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-2.5 text-label font-bold whitespace-nowrap text-white hover:bg-white/20 group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
              <LogOut aria-hidden className="size-4 shrink-0" />
              <span className="group-data-[collapsible=icon]:sr-only">Sign out</span>
            </button>
          </form>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
