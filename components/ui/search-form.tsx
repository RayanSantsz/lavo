import Link from "next/link";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/field";

export function SearchForm({
  defaultValue = "",
  placeholder,
  params = {},
  label = "Buscar",
  basePath,
}: {
  defaultValue?: string;
  placeholder: string;
  params?: Record<string, string | undefined>;
  label?: string;
  basePath: string;
}) {
  return (
    <form action={basePath} method="get" className="flex min-w-0 flex-1 items-center gap-2" role="search">
      {Object.entries(params).map(([key, value]) =>
        value ? <input key={key} type="hidden" name={key} value={value} /> : null,
      )}
      <div className="relative min-w-0 flex-1 sm:max-w-xs">
        <Input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={placeholder}
          aria-label={label}
          startIcon={<Search className="size-4" aria-hidden="true" />}
          className="h-11"
        />
        {defaultValue ? (
          <Link
            href={basePath}
            aria-label="Limpar busca"
            className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-pill text-fg-muted hover:bg-surface-hover hover:text-fg"
          >
            <X className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <button
        type="submit"
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
      >
        Buscar
      </button>
    </form>
  );
}
