import { Skeleton } from "@/components/ui/card";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading the scanner">
      <Skeleton className="mb-2 h-8 w-48" />
      <Skeleton className="mb-6 h-4 w-full max-w-xl" />
      <Skeleton className="mb-6 h-9 w-full max-w-md rounded-full" />
      <Skeleton className="aspect-[4/3] w-full max-w-2xl rounded-2xl" />
    </div>
  );
}
