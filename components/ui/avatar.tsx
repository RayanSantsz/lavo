import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

const sizes = {
  sm: "size-7 text-caption",
  md: "size-9 text-caption",
  lg: "size-12 text-subtitle",
} as const;

export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-pill bg-accent-soft font-bold text-accent",
        sizes[size],
        className,
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
