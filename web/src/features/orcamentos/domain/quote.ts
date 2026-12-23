import type { Quote, QuoteItem, QuoteStatus } from "./entities";

export const QUOTE_STATUS_CONFIG: Record<
  QuoteStatus,
  { label: string; tone: "neutral" | "info" | "accent" | "success" | "danger" | "warning" }
> = {
  rascunho: { label: "Rascunho", tone: "neutral" },
  enviado: { label: "Enviado", tone: "info" },
  aprovado: { label: "Aprovado", tone: "success" },
  recusado: { label: "Recusado", tone: "danger" },
  expirado: { label: "Expirado", tone: "warning" },
};

export function itemSubtotal(item: Pick<QuoteItem, "quantity" | "unitPriceCents">) {
  return Math.round(item.quantity * item.unitPriceCents);
}

/** Deslocamento é calculado no servidor: ida (ou ida e volta) × valor por km. */
export function travelTotalCents(input: {
  distanceKm: number;
  rateCentsPerKm: number;
  roundTrip: boolean;
}) {
  const distance = Math.max(0, Number.isFinite(input.distanceKm) ? input.distanceKm : 0);
  const rate = Math.max(0, Number.isFinite(input.rateCentsPerKm) ? Math.round(input.rateCentsPerKm) : 0);
  const billableKm = input.roundTrip ? distance * 2 : distance;
  return {
    billableKm: Math.round(billableKm * 1000) / 1000,
    totalCents: Math.max(0, Math.round(billableKm * rate)),
  };
}

/**
 * Total do orçamento = subtotal - desconto + deslocamento.
 * O desconto continua limitado ao subtotal: não abate o deslocamento.
 */
export function computeQuoteTotals(
  items: Array<Pick<QuoteItem, "quantity" | "unitPriceCents">>,
  discountCents = 0,
  travelCents = 0,
) {
  const subtotalCents = items.reduce((total, item) => total + itemSubtotal(item), 0);
  const safeDiscount = Math.min(Math.max(0, Math.round(discountCents)), subtotalCents);
  const safeTravel = Math.max(0, Math.round(Number.isFinite(travelCents) ? travelCents : 0));
  return {
    subtotalCents,
    discountCents: safeDiscount,
    travelCents: safeTravel,
    totalCents: subtotalCents - safeDiscount + safeTravel,
  };
}

export function isQuoteExpired(quote: Pick<Quote, "validUntil" | "status">, now = new Date()) {
  if (quote.status === "aprovado" || quote.status === "recusado") return false;
  return new Date(quote.validUntil).getTime() < now.getTime();
}

/** Recalcula o status exibido sem gravar (expiração é derivada). */
export function effectiveQuoteStatus(
  quote: Pick<Quote, "validUntil" | "status">,
  now = new Date(),
): QuoteStatus {
  if (quote.status === "enviado" && isQuoteExpired(quote, now)) return "expirado";
  return quote.status;
}

export function quoteNumberLabel(number: number) {
  return `ORC-${String(number).padStart(4, "0")}`;
}

export function workOrderNumberLabel(number: number) {
  return `OS-${String(number).padStart(4, "0")}`;
}

/** Link público do orçamento; a base vem de VITE_APP_URL na camada de ambiente. */
export function publicQuoteUrl(token: string, baseUrl: string) {
  return `${baseUrl.replace(/\/$/, "")}/orcamento/${token}`;
}

export function whatsappMessage(input: {
  customerName: string;
  number: number;
  totalCents: number;
  validUntil: string;
  url: string;
}) {
  const total = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    input.totalCents / 100,
  );
  const validity = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(input.validUntil));
  return [
    `Olá, ${input.customerName.split(" ")[0]}! Tudo bem?`,
    "",
    `Segue o orçamento ${quoteNumberLabel(input.number)} da Lavô: ${total}.`,
    `Validade: ${validity}.`,
    "",
    `Você pode revisar e aprovar por aqui: ${input.url}`,
  ].join("\n");
}
