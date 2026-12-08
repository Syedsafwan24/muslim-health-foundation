import type { ApplicationStatus } from "@prisma/client";

// Case lifecycle. DRAFT is the clerk's unfinished entry. Finishing it records the case as
// approved (with its amount), pending a decision (COMMITTEE_REVIEW, shown as "Pending"), or
// rejected (with remarks). A pending case is later approved or rejected by the general secretary
// or super admin. Payment states follow the payments.
// A recorded case can still be rejected later (with remarks) until money goes out; the super admin
// can bring a rejected case back. The other review states in the enum are unused dead ends, so old
// rows cannot move anywhere unexpected. Any transition not in this map throws.
export const TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: ["APPROVED", "COMMITTEE_REVIEW", "REJECTED"],
  COMMITTEE_REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["PAYMENT_PENDING", "PAID", "CLOSED", "REJECTED"],
  PARTIALLY_APPROVED: ["PAYMENT_PENDING", "PAID", "CLOSED", "REJECTED"], // legacy rows only
  // PAID → PAYMENT_PENDING happens when a payment is cancelled or bounces.
  PAYMENT_PENDING: ["PAID", "CLOSED", "REJECTED"],
  REJECTED: ["APPROVED", "COMMITTEE_REVIEW"], // super admin reopens (back to pending when never approved)
  PAID: ["CLOSED", "PAYMENT_PENDING"],
  CLOSED: [], // reopening is a separate SUPER_ADMIN action
  SUBMITTED: [], UNDER_VERIFICATION: [], ON_HOLD: [], DEFERRED: [],
};

export class TransitionError extends Error {}

export function assertTransition(from: ApplicationStatus, to: ApplicationStatus): void {
  if (!TRANSITIONS[from].includes(to)) {
    throw new TransitionError(`A case cannot move from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}.`);
  }
}

export const canTransition = (from: ApplicationStatus, to: ApplicationStatus) => TRANSITIONS[from].includes(to);

/**
 * The file closes when a payment is recorded (lockedAt), or when the case is closed or rejected.
 * Only the super admin can reopen it. Payments themselves stay manageable (a bounced cheque still
 * needs a new one), but the application, its people and its documents are frozen.
 */
export const isLocked = (a: { status: ApplicationStatus; lockedAt: Date | null }) =>
  !!a.lockedAt || a.status === "CLOSED" || a.status === "REJECTED";
/** Case details may be edited until the file closes. */
export const EDITABLE = (a: { status: ApplicationStatus; lockedAt: Date | null }) => !isLocked(a);
/** Cases that may still be rejected: recorded, not yet paid out. */
export const REJECTABLE: ApplicationStatus[] = ["COMMITTEE_REVIEW", "APPROVED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"];
/** Payments may be recorded against these. */
export const PAYABLE: ApplicationStatus[] = ["APPROVED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"];
/** Open = not yet finished. */
export const OPEN_STATUSES: ApplicationStatus[] = ["DRAFT", "COMMITTEE_REVIEW", "APPROVED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"];
/** Statuses a clerk can filter by. The unused review states are left out. */
export const LIVE_STATUSES: ApplicationStatus[] = ["DRAFT", "COMMITTEE_REVIEW", "APPROVED", "PAYMENT_PENDING", "PAID", "CLOSED", "REJECTED"];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_VERIFICATION: "Under verification",
  ON_HOLD: "On hold",
  COMMITTEE_REVIEW: "Pending",
  APPROVED: "Approved",
  PARTIALLY_APPROVED: "Partially approved",
  REJECTED: "Rejected",
  DEFERRED: "Deferred",
  PAYMENT_PENDING: "Payment pending",
  PAID: "Paid",
  CLOSED: "Closed",
};
