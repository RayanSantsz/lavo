import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";

export default function CustomersLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <PageHeader title="Clientes" description="Carregando a carteira de clientes…" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Skeleton className="h-11 w-full sm:max-w-xs" />
        <Skeleton className="h-11 w-64" />
      </div>
      <TableSkeleton rows={8} columns={5} />
    </div>
  );
}
