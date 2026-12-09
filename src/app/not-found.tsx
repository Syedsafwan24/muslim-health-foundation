import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Any address that does not exist (outside the app's own pages). */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper p-4">
      <div className="max-w-lg rounded-sheet bg-sheet p-8 text-center shadow-sheet">
        <SearchX aria-hidden className="mx-auto size-8 text-navy-400" />
        <h1 className="mt-3 text-h2 text-navy-900">This page was not found</h1>
        <p className="mt-2 text-body text-slate-body">The address may be mistyped, or the page has moved.</p>
        <Button asChild className="mt-6"><Link href="/dashboard">Back to the dashboard</Link></Button>
      </div>
    </main>
  );
}
