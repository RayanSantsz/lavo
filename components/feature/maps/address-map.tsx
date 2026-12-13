import { ExternalLink, MapPin, Navigation } from "lucide-react";
import type { Address } from "@/domain/entities";
import { formatAddress, mapsDirectionsUrl, mapsEmbedUrl, mapsSearchUrl } from "@/lib/maps";

type AddressMapProps = {
  address: Address;
  /** Altura do mapa em pixels; usada só quando há chave do Google Maps. */
  height?: number;
  className?: string;
};

export function AddressMap({ address, height = 220, className }: AddressMapProps) {
  const embed = mapsEmbedUrl(address);
  const label = formatAddress(address);

  if (embed) {
    return (
      <div className={className}>
        <iframe
          title={`Mapa de ${label}`}
          src={embed}
          width="100%"
          height={height}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="block w-full rounded-card border border-border"
        />
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <a
            href={mapsDirectionsUrl(address)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-accent hover:underline"
          >
            <Navigation className="size-3.5" aria-hidden="true" />
            Traçar rota
          </a>
          <a
            href={mapsSearchUrl(address)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-fg-soft hover:text-fg"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Abrir no Google Maps
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="rounded-card border border-border bg-surface-sunken p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent">
            <MapPin className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-body font-semibold text-fg">{label}</p>
            <p className="mt-1 text-caption text-fg-soft">
              Use os links abaixo para abrir o endereço ou traçar a rota no Google Maps.
            </p>
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <a
          href={mapsDirectionsUrl(address)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-accent hover:underline"
        >
          <Navigation className="size-3.5" aria-hidden="true" />
          Traçar rota
        </a>
        <a
          href={mapsSearchUrl(address)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 text-caption font-semibold text-fg-soft hover:text-fg"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Abrir no Google Maps
        </a>
      </div>
    </div>
  );
}
