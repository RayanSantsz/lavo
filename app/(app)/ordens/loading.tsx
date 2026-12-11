import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";

export default function OrdersLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <PageHeader title="Ordens de serviço" description="Carregando a produção…" />
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton className="h-11 w-full sm:max-w-xs" />
          <Skeleton className="h-11 w-44" />
        </div>
        <Skeleton className="h-9 w-full max-w-2xl" />
      </div>
      <TableSkeleton rows={8} columns={6} />
    </div>
  );
}
