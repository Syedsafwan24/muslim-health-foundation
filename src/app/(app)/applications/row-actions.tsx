"use client";

import { DeleteButton } from "@/components/app/delete-button";
import { DiscardDraft } from "./[id]/case-client";

/** The Delete button on a list row. Stops the click (and the dialog's clicks) from opening the case. */
export function RowActions({ id, caseNo, draft }: { id: string; caseNo: string; draft: boolean }) {
  return (
    <span className="inline-flex" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {draft ? <DiscardDraft id={id} inList /> : <DeleteButton kind="case" id={id} name={`case ${caseNo}`} small />}
    </span>
  );
}
