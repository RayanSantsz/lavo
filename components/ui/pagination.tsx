import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Pagination({
  page,
  pageCount,
  total,
  basePath,
  params = {},
  perPage = 20,
}: {
  page: number;
  pageCount: number;
  total: number;
  basePath: string;
  params?: Record<string, string | undefined>;
  perPage?: number;
}) {
  if (pageCount <= 1) {
    return (
      <p className="text-caption text-fg-muted">
        {total} {total === 1 ? "registro" : "registros"}
      </p>
    );
  }

  function href(target: number) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
    if (target > 1) search.set("pagina", String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  }

  const start = (page - 1) * perPage + 1;
  const end = Math.min(page * perPage, total);

  return (
    <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-caption text-fg-muted tabular">
        {start}–{end} de {total}
      </p>
      <div className="flex items-center gap-1">
        <Link
          href={href(Math.max(1, page - 1))}
          aria-disabled={page === 1}
          aria-label="Página anterior"
          className={cn(
            "flex size-11 items-center justify-center rounded-pill text-fg-soft transition-fast sm:size-9",
            page === 1 ? "pointer-events-none opacity-40" : "hover:bg-surface-hover hover:text-fg",
          )}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <span className="px-2 text-caption text-fg-soft tabular">
          Página {page} de {pageCount}
        </span>
        <Link
          href={href(Math.min(pageCount, page + 1))}
          aria-disabled={page === pageCount}
          aria-label="Próxima página"
          className={cn(
            "flex size-11 items-center justify-center rounded-pill text-fg-soft transition-fast sm:size-9",
            page === pageCount ? "pointer-events-none opacity-40" : "hover:bg-surface-hover hover:text-fg",
          )}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </nav>
  );
}
