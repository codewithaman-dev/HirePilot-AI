import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      className="flex min-h-screen flex-col bg-[#F8FAFC] px-4 py-10 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading HirePilot AI"
    >
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div className="space-y-2">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>

        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </div>
  );
}
