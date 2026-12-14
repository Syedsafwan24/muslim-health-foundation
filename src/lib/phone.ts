// Donor mobile numbers, stored as +<country code><number>. India and the Gulf are offered by name;
// any other country is typed in full with its + code.

export const COUNTRIES = [
  { dial: "91", label: "India", digits: 10 },
  { dial: "971", label: "UAE", digits: 9 },
  { dial: "966", label: "Saudi", digits: 9 },
  { dial: "974", label: "Qatar", digits: 8 },
  { dial: "965", label: "Kuwait", digits: 8 },
  { dial: "973", label: "Bahrain", digits: 8 },
  { dial: "968", label: "Oman", digits: 8 },
] as const;

/** Country and local number of whatever was stored or pasted. Numbers saved before country codes existed are Indian. */
export function splitPhone(raw: string | null | undefined): { dial: string; number: string } {
  const s = (raw ?? "").replace(/[^\d+]/g, "").replace(/^00/, "+");
  const digits = s.replace(/\D/g, "");
  const c = COUNTRIES.find((x) => digits.startsWith(x.dial) && (s.startsWith("+") || digits.length === x.dial.length + x.digits));
  if (c) return { dial: c.dial, number: digits.slice(c.dial.length) };
  return s.startsWith("+") ? { dial: "", number: s } : { dial: "91", number: digits };
}

/** "+971501234567", or null when the number is not valid for its country. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const { dial, number } = splitPhone(raw);
  const c = COUNTRIES.find((x) => x.dial === dial);
  if (!c) return /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
  // People often write the country code or a leading 0 again: 0501234567, 91 98765 43210.
  let n = number;
  if (n.length === c.dial.length + c.digits && n.startsWith(c.dial)) n = n.slice(c.dial.length);
  n = n.replace(/^0+/, "");
  return n.length === c.digits ? `+${c.dial}${n}` : null;
}

/** "+971 501234567" for reading. A number that cannot be understood is shown as it was typed. */
export function formatPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const full = normalizePhone(raw);
  if (!full) return raw;
  const { dial, number } = splitPhone(full);
  return dial ? `+${dial} ${number}` : number;
}

/** Opens a WhatsApp chat with the message typed; the clerk presses Send. */
export function whatsappUrl(raw: string | null | undefined, text: string): string | null {
  const full = normalizePhone(raw);
  return full ? `https://wa.me/${full.slice(1)}?text=${encodeURIComponent(text)}` : null;
}
