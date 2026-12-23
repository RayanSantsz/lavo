import { cn } from "@/lib/cn";

/** Espuma do Design System: três bolhas subindo, para carregamento de página/seção. */
export function FoamLoader({
  large = false,
  className,
  label = "Carregando",
}: {
  large?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <span className={cn("lv-foam", large && "lv-foam--lg", className)} role="status" aria-label={label}>
      <i />
      <i />
      <i />
    </span>
  );
}
