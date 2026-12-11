import Image from "next/image";
import { cn } from "@/lib/cn";

interface LogoMarkProps {
  className?: string;
  size?: number;
  /** Quando true, desenha o tile de app (fundo primÃ¡rio, raio 14). */
  tile?: boolean;
}

/**
 * Novo sÃ­mbolo do LavÃ´: sofÃ¡ com a gota d'Ã¡gua.
 * O arquivo Ã© o recorte transparente da marca oficial.
 */
export function LogoMark({ className, size = 28, tile = false }: LogoMarkProps) {
  if (tile) {
    const tileSize = Math.max(size, 20);
    return (
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center rounded-card bg-primary",
          className,
        )}
        style={{ width: tileSize, height: tileSize }}
        aria-hidden="true"
      >
        <Image
          src="/brand/lavo-mark.png"
          alt=""
          width={Math.round(tileSize * 0.66)}
          height={Math.round(tileSize * 0.66)}
          className="object-contain"
        />
      </span>
    );
  }

  return (
    <Image
      src="/brand/lavo-mark.png"
      alt=""
      width={size}
      height={size}
      className={cn("shrink-0 object-contain", className)}
      aria-hidden="true"
    />
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={compact ? 24 : 30} />
      <span
        className={cn(
          "font-extrabold tracking-[-0.03em] text-fg",
          compact ? "text-title" : "text-brand leading-none",
        )}
      >
        LavÃ´
      </span>
    </span>
  );
}

