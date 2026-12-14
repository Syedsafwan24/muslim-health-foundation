"use client";

import { useEffect, useState } from "react";
import { COUNTRIES, splitPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { inputClass } from "./inputs";

const join = (p: { dial: string; number: string }) => (p.dial ? (p.number ? `+${p.dial}${p.number}` : "") : p.number);

/** Mobile number with its country code (India, UAE, Saudi, Gulf). The value is "+971501234567", or "" when empty. */
export function PhoneInput({ id, value, onChange, invalid, label = "Mobile number" }: {
  id?: string;
  value: string | null | undefined;
  onChange: (v: string) => void;
  invalid?: boolean;
  /** Read out for the country box; the number's visible label sits outside. */
  label?: string;
}) {
  const [p, setP] = useState(() => splitPhone(value));
  // Follow a reset from outside, keeping the chosen country while the number is only cleared.
  useEffect(() => {
    if ((value ?? "") !== join(p)) setP(value ? splitPhone(value) : { dial: p.dial || "91", number: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const set = (next: { dial: string; number: string }) => { setP(next); onChange(join(next)); };
  return (
    <div className="flex gap-1.5">
      <select
        value={p.dial}
        onChange={(e) => set({ dial: e.target.value, number: p.number.replace(/^\+/, "") })}
        aria-label={`${label}: country`}
        className={cn(inputClass, "w-[7.4rem] shrink-0 px-2")}
      >
        {COUNTRIES.map((c) => <option key={c.dial} value={c.dial}>+{c.dial} {c.label}</option>)}
        <option value="">Other</option>
      </select>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={p.number}
        aria-invalid={invalid || undefined}
        placeholder={p.dial ? "" : "+44…"}
        className={cn(inputClass, "min-w-0 flex-1 tabular-nums")}
        onChange={(e) => {
          const t = e.target.value;
          // A pasted +971… or 00971… picks the country by itself.
          set(/^\s*(\+|00)/.test(t) ? splitPhone(t) : { dial: p.dial, number: t.replace(/[^\d]/g, "") });
        }}
      />
    </div>
  );
}
