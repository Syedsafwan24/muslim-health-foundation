"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import { ArrowLeftRight, Pencil, Plus, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FormField, MoneyInput, Select, TextInput } from "@/components/app/inputs";
import { toDateInput } from "@/lib/fy";
import { bankSchema, bankTransferSchema } from "@/lib/validators";
import { saveMaster } from "../settings/actions";
import { moveMoney, undoMove } from "./actions";

type BankInput = z.input<typeof bankSchema>;
type MoveInput = z.input<typeof bankTransferSchema>;
type Opt = { value: string; label: string };

export function BankDialog({ initial }: { initial?: BankInput }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<BankInput>({
    resolver: zodResolver(bankSchema),
    defaultValues: initial ?? { kind: "bank", name: "", branch: "", accountLast4: "", isOwnAccount: true },
  });
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild>{initial ? <Button variant="outline" size="sm"><Pencil aria-hidden /> Edit</Button> : <Button><Plus aria-hidden /> Add bank</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <form className="space-y-4" onSubmit={handleSubmit((v) => start(async () => {
          const r = await saveMaster(v);
          if (!r.ok) return void toast.error(r.error);
          toast.success(initial ? "Bank saved" : "Bank added");
          setOpen(false); router.refresh();
        }))}>
          <DialogHeader>
            <DialogTitle>{initial ? `Edit ${initial.name}` : "Add bank"}</DialogTitle>
            <DialogDescription>Only the last 4 digits of the account number are kept.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="b-name" label="Bank name" error={errors.name?.message} required className="sm:col-span-2"><TextInput id="b-name" {...register("name")} /></FormField>
            <FormField id="b-branch" label="Branch"><TextInput id="b-branch" {...register("branch")} /></FormField>
            <FormField id="b-last4" label="Account no. (last 4 digits)" error={errors.accountLast4?.message}><TextInput id="b-last4" inputMode="numeric" maxLength={4} {...register("accountLast4")} /></FormField>
            <label className="flex min-h-11 items-center gap-2 text-ui sm:col-span-2"><input type="checkbox" {...register("isOwnAccount")} /> This is the trust&apos;s own account</label>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={pending}>{initial ? "Save bank" : "Add bank"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MoveDialog({ accounts, funds }: { accounts: Opt[]; funds: Opt[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<MoveInput>({
    resolver: zodResolver(bankTransferSchema),
    defaultValues: { from: "", to: "", fundId: funds.length === 1 ? funds[0].value : "", amountPaise: 0n, transferDate: toDateInput(new Date()), note: "" },
  });
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild><Button variant="outline"><ArrowLeftRight aria-hidden /> Move money</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <form className="space-y-4" onSubmit={handleSubmit((v) => start(async () => {
          const r = await moveMoney(v);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Money moved");
          setOpen(false); router.refresh();
        }))}>
          <DialogHeader>
            <DialogTitle>Move money</DialogTitle>
            <DialogDescription>For cash paid into a bank, cash taken out, or a transfer between two accounts. The fund&apos;s total stays the same.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="t-from" label="From" error={errors.from?.message} required><Select id="t-from" {...register("from")} options={accounts} placeholder="Choose" invalid={!!errors.from} /></FormField>
            <FormField id="t-to" label="To" error={errors.to?.message} required><Select id="t-to" {...register("to")} options={accounts} placeholder="Choose" invalid={!!errors.to} /></FormField>
            <FormField id="t-fund" label="Fund" error={errors.fundId?.message} required><Select id="t-fund" {...register("fundId")} options={funds} placeholder="Choose the fund" invalid={!!errors.fundId} /></FormField>
            <FormField id="t-amount" label="Amount" error={errors.amountPaise?.message} required>
              <Controller control={control} name="amountPaise" render={({ field }) => <MoneyInput id="t-amount" value={field.value as bigint} onChange={(v) => field.onChange(v ?? 0n)} />} />
            </FormField>
            <FormField id="t-date" label="Date" error={errors.transferDate?.message} required><TextInput id="t-date" type="date" {...register("transferDate")} /></FormField>
            <FormField id="t-note" label="Note"><TextInput id="t-note" placeholder="Slip or transfer number" {...register("note")} /></FormField>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={pending}>Move money</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UndoMove({ id, what }: { id: string; what: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => {
      if (!window.confirm(`Undo this entry? ${what} goes back to where it was.`)) return;
      start(async () => {
        const r = await undoMove({ id });
        if (!r.ok) return void toast.error(r.error);
        toast.success("Entry undone"); router.refresh();
      });
    }}><Undo2 aria-hidden /> Undo</Button>
  );
}
