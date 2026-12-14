"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/app/delete-button";
import { DiscardDraft } from "./[id]/case-client";

/** Print and Delete on a list row. Stops the click (and the dialog's clicks) from opening the case. */
export function RowActions({ id, caseNo, draft, canPrint, canDelete }: { id: string; caseNo: string; draft: boolean; canPrint: boolean; canDelete: boolean }) {
  return (
    <span className="inline-flex gap-2 md:flex-col" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {canPrint && <Button asChild variant="outline" size="sm"><a href={`/api/export/case-sheet?id=${id}`} target="_blank" rel="noopener"><Printer aria-hidden /> Print</a></Button>}
      {canDelete && (draft ? <DiscardDraft id={id} inList /> : <DeleteButton kind="case" id={id} name={`case ${caseNo}`} small />)}
    </span>
  );
}
