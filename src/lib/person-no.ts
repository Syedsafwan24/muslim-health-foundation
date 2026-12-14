// The number printed for a person is the number of the application they are on: application 05 has
// patient P-05 and applicant A-05. A draft has no number yet, so the person's own code is shown.
type Numbered = { serial: number };

export const personNo = (role: "P" | "A", serial: number) => `${role}-${String(serial).padStart(2, "0")}`;

export function asPatient<T extends { personCode: string }>(a: Numbered & { patient: T }): T {
  return a.serial > 0 ? { ...a.patient, personCode: personNo("P", a.serial) } : a.patient;
}
export function asApplicant<T extends { personCode: string }>(a: Numbered & { applicant: T }): T {
  return a.serial > 0 ? { ...a.applicant, personCode: personNo("A", a.serial) } : a.applicant;
}

/** "P-05", "a5", "P-5" → the application number typed, and in which role. */
export function parsePersonNo(q: string): { role: "P" | "A"; serial: number } | null {
  const m = /^([pa])\s*-?\s*0*(\d{1,7})$/i.exec(q.trim());
  return m && Number(m[2]) > 0 ? { role: m[1].toUpperCase() as "P" | "A", serial: Number(m[2]) } : null;
}
