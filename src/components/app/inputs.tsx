"use client";

import { forwardRef, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { groupRupees, paiseToRupeeString, parseRupees } from "@/lib/money";

export const inputClass =
  "h-12 w-full rounded-control border border-rule bg-sheet px-3.5 text-ui text-navy-900 placeholder:text-slate-body/70 transition-colors duration-[120ms] focus-visible:border-info disabled:cursor-not-allowed disabled:bg-navy-50 aria-[invalid=true]:border-rejected";

/** Indian grouping as you type (1,25,000); the value is BigInt paise. */
export function MoneyInput({
  value, onChange, id, invalid, disabled, placeholder, max, onOverMax, onKeyDown, "data-book-nav": bookNav, "aria-describedby": describedBy,
}: {
  value: bigint | null | undefined;
  onChange: (v: bigint | null) => void;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Upper limit in paise; keystrokes that would go past it are ignored. */
  max?: bigint | null;
  /** Called when a keystroke is ignored for going past `max`. */
  onOverMax?: () => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  "data-book-nav"?: string;
  "aria-describedby"?: string;
}) {
  const [text, setText] = useState(() => groupRupees(paiseToRupeeString(value)));
  // Follow external resets without fighting the user's typing.
  useEffect(() => {
    const current = parseRupees(text);
    if ((value ?? null) !== current) setText(groupRupees(paiseToRupeeString(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-body">₹</span>
      <input
        id={id}
        onKeyDown={onKeyDown}
        data-book-nav={bookNav}
        inputMode="decimal"
        autoComplete="off"
        className={cn(inputClass, "pl-8 tabular-nums")}
        value={text}
        disabled={disabled}
        placeholder={placeholder ?? "0"}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => {
          const g = groupRupees(e.target.value);
          if (max != null && g !== "" && parseRupees(g)! > max) return onOverMax?.();
          setText(g);
          onChange(g === "" ? null : parseRupees(g));
        }}
      />
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function TextInput({ className, invalid, ...p }, ref) {
    if (p.type === "password") return <PasswordBox ref={ref} className={className} invalid={invalid} {...p} />;
    return <input ref={ref} className={cn(inputClass, className)} aria-invalid={invalid || undefined} {...p} />;
  },
);

/** Every password field gets a Show button, so an older user can check what they typed. */
const PasswordBox = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function PasswordBox({ className, invalid, ...p }, ref) {
    const [show, setShow] = useState(false);
    return (
      <div className="relative">
        <input ref={ref} className={cn(inputClass, "pr-24", className)} aria-invalid={invalid || undefined} {...p} type={show ? "text" : "password"} />
        <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}
          className="absolute inset-y-0 right-1.5 my-auto flex h-10 items-center gap-1.5 rounded-full px-3 text-label font-bold text-navy-700 hover:bg-navy-50">
          {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          {show ? "Hide" : "Show"}
        </button>
      </div>
    );
  },
);

export const TextArea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function TextArea({ className, invalid, ...p }, ref) {
    return <textarea ref={ref} className={cn(inputClass, "h-auto min-h-24 py-2 leading-6", className)} aria-invalid={invalid || undefined} {...p} />;
  },
);

export { Select } from "./select";

/** Label + control + helper/error, with ids wired for screen readers. */
export function FormField({
  id, label, error, hint, children, className, required,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-caption font-bold text-navy-900">
        {label}
        {required && <span className="text-rejected"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-caption text-rejected">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-caption text-slate-body">{hint}</p>
      ) : null}
    </div>
  );
}

/** Case number in a list row; the row itself opens the case. A draft has no number yet. */
export function CaseNo({ value, className }: { value: string; className?: string }) {
  if (value.startsWith("DRAFT/")) return <span className={cn("whitespace-nowrap text-[14px] text-slate-body italic", className)}>Not numbered yet</span>;
  return <span className={cn("whitespace-nowrap text-[14px] font-semibold tracking-[0.01em] tabular-nums text-info underline underline-offset-2", className)}>{value}</span>;
}
