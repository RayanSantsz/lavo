import type { Address } from "@/domain/entities";

/** Endereço em uma linha, no formato que o Google Maps entende. */
export function formatAddress(address: Address): string {
  return [
    address.street,
    address.number,
    address.district,
    address.city,
    address.state,
    address.cep ? `CEP ${address.cep}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function mapsSearchUrl(address: Address): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formatAddress(address))}`;
}

export function mapsDirectionsUrl(address: Address): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(formatAddress(address))}`;
}

/**
 * URL do Google Maps Embed API.
 *
 * A chave é pública por natureza (aparece no iframe), por isso vive em
 * NEXT_PUBLIC_GOOGLE_MAPS_API_KEY e deve ser restrita por HTTP referrer no
 * Google Cloud. Sem chave, a interface cai no cartão de endereço com links.
 */
export function mapsEmbedUrl(address: Address): string | null {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const query = encodeURIComponent(formatAddress(address));
  return `https://www.google.com/maps/embed/v1/place?key=${key}&q=${query}&zoom=16&language=pt-BR&region=BR`;
}
