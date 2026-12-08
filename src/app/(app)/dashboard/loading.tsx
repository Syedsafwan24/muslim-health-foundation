import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-6">
      <Skeleton className="h-14 w-80 max-w-full" />
      <div className="flex flex-wrap gap-6">
        <Skeleton className="h-64 flex-[2_1_520px] rounded-[22px]" />
        <Skeleton className="h-64 flex-[1_1_300px] rounded-[22px]" />
      </div>
      <div className="flex flex-wrap gap-6">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-44 flex-[1_1_200px] rounded-[22px]" />)}
      </div>
      <div className="flex flex-wrap gap-6">
        <Skeleton className="h-80 flex-[2_1_460px] rounded-[22px]" />
        <Skeleton className="h-80 flex-[1_1_300px] rounded-[22px]" />
      </div>
    </div>
  );
}
