import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { requirePage } from "@/lib/auth/context";
import { can, ROLE_LABEL } from "@/lib/auth/permissions";
import { listUsers } from "@/lib/db/queries/admin";
import { fmtDateTime } from "@/lib/fy";
import { Pill, SheetPanel } from "@/components/app/bits";
import { UserDialog } from "../settings-forms";

export const metadata: Metadata = { title: "Users" };

export default async function UsersSettings() {
  const ctx = await requirePage("users.manage");
  const users = await listUsers(ctx);
  const manage = can(ctx, "users.manage");
  const th = "px-3 py-3 text-caption font-semibold whitespace-nowrap";
  return (
    <div className="space-y-6">
      <SheetPanel title="Users" bodyClassName="p-0" action={manage && <UserDialog />}>
        <div className="relative overflow-x-auto"><table className="table-soft w-full text-ui sm:min-w-[720px]">
          <thead className="text-left text-slate-body"><tr><th className={th}>Name</th><th className={cn(th, "max-sm:hidden")}>Email</th><th className={cn(th, "max-sm:hidden")}>Job</th><th className={cn(th, "max-sm:hidden")}>Status</th><th className={cn(th, "max-sm:hidden")}>Last sign-in</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {users.map((u) => {
              // Shown in their own column on wider screens, under the name on phones.
              const tags = <>
                {u.isActive ? <Pill tone="approved">Active</Pill> : <Pill tone="slate">Deactivated</Pill>}
                {u.hideCases ? <Pill tone="redacted">Applications hidden</Pill> : u.forceMeetingMode && <Pill tone="redacted">Names hidden</Pill>}
                {u.locked && <Pill tone="rejected">Locked out</Pill>}
              </>;
              return (
              <tr key={u.id} className={`h-[var(--row-h)] border-b border-rule ${u.isActive ? "" : "text-slate-body"}`}>
                <td className="px-3 py-2 font-medium">{u.name}<span className="block text-caption font-normal text-slate-body sm:hidden">{u.email} · {ROLE_LABEL[u.role]}</span><span className="mt-1 flex flex-wrap gap-1 sm:hidden">{tags}</span></td>
                <td className="px-3 max-sm:hidden">{u.email}</td>
                <td className="px-3 max-sm:hidden">{ROLE_LABEL[u.role]}</td>
                <td className="px-3 py-2 max-sm:hidden"><span className="flex flex-wrap gap-1">{tags}</span></td>
                <td className="px-3 max-sm:hidden">{fmtDateTime(u.lastLoginAt)}</td>
                <td className="px-3 text-right">{manage && <UserDialog user={u} />}</td>
              </tr>
              );
            })}
          </tbody>
        </table></div>
      </SheetPanel>
    </div>
  );
}
