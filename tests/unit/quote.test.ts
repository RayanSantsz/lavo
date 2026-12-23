// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import {
  QUOTE_STATUS_CONFIG,
  computeQuoteTotals,
  effectiveQuoteStatus,
  isQuoteExpired,
  itemSubtotal,
  publicQuoteUrl,
  quoteNumberLabel,
  travelTotalCents,
  whatsappMessage,
  workOrderNumberLabel,
} from "@/domain/quote";
import { publicAppUrl } from "@/lib/app-url";
import type { QuoteStatus } from "@/domain/entities";

const NOW = new Date("2026-01-10T12:00:00.000Z");

describe("subtotais e totais do orçamento", () => {
  it("multiplica quantidade pelo preço unitário", () => {
    expect(itemSubtotal({ quantity: 2, unitPriceCents: 18000 })).toBe(36000);
    expect(itemSubtotal({ quantity: 1, unitPriceCents: 1 })).toBe(1);
  });

  it("arredonda o subtotal para centavos inteiros", () => {
    expect(itemSubtotal({ quantity: 1.5, unitPriceCents: 333 })).toBe(500);
    expect(itemSubtotal({ quantity: 0.5, unitPriceCents: 1001 })).toBe(501);
    expect(Number.isInteger(itemSubtotal({ quantity: 3, unitPriceCents: 99 }))).toBe(true);
  });

  it("soma os itens e aplica desconto", () => {
    const items = [
      { quantity: 2, unitPriceCents: 24000 },
      { quantity: 1, unitPriceCents: 9000 },
    ];
    expect(computeQuoteTotals(items)).toEqual({
      subtotalCents: 57000,
      discountCents: 0,
      travelCents: 0,
      totalCents: 57000,
    });
    expect(computeQuoteTotals(items, 4000)).toEqual({
      subtotalCents: 57000,
      discountCents: 4000,
      travelCents: 0,
      totalCents: 53000,
    });
  });

  it("limita o desconto ao subtotal", () => {
    const items = [{ quantity: 1, unitPriceCents: 10000 }];
    expect(computeQuoteTotals(items, 999999)).toEqual({
      subtotalCents: 10000,
      discountCents: 10000,
      travelCents: 0,
      totalCents: 0,
    });
  });

  it("desconto negativo vira zero", () => {
    const items = [{ quantity: 1, unitPriceCents: 10000 }];
    expect(computeQuoteTotals(items, -500)).toEqual({
      subtotalCents: 10000,
      discountCents: 0,
      travelCents: 0,
      totalCents: 10000,
    });
  });

  it("arredonda desconto fracionário", () => {
    const items = [{ quantity: 1, unitPriceCents: 10000 }];
    expect(computeQuoteTotals(items, 100.4).discountCents).toBe(100);
    expect(computeQuoteTotals(items, 100.6).discountCents).toBe(101);
  });

  it("orçamento sem itens soma zero", () => {
    expect(computeQuoteTotals([])).toEqual({
      subtotalCents: 0,
      discountCents: 0,
      travelCents: 0,
      totalCents: 0,
    });
    expect(computeQuoteTotals([], 500)).toEqual({
      subtotalCents: 0,
      discountCents: 0,
      travelCents: 0,
      totalCents: 0,
    });
  });

  it("deslocamento entra depois do desconto e nunca é negativo", () => {
    const items = [{ quantity: 1, unitPriceCents: 20000 }];
    expect(computeQuoteTotals(items, 5000, 3500)).toEqual({
      subtotalCents: 20000,
      discountCents: 5000,
      travelCents: 3500,
      totalCents: 18500,
    });
    // desconto não abate o deslocamento
    expect(computeQuoteTotals(items, 99999, 3000).totalCents).toBe(3000);
    // valores inválidos viram zero
    expect(computeQuoteTotals(items, 0, -100).travelCents).toBe(0);
    expect(computeQuoteTotals(items, 0, Number.NaN).travelCents).toBe(0);
    expect(computeQuoteTotals(items, 0, 1000.4).travelCents).toBe(1000);
  });
});

describe("deslocamento (ida/volta × valor por km)", () => {
  it("cobra só a ida quando não é ida e volta", () => {
    expect(travelTotalCents({ distanceKm: 10, rateCentsPerKm: 250, roundTrip: false })).toEqual({
      billableKm: 10,
      totalCents: 2500,
    });
  });

  it("dobra a distância na ida e volta", () => {
    expect(travelTotalCents({ distanceKm: 7.5, rateCentsPerKm: 200, roundTrip: true })).toEqual({
      billableKm: 15,
      totalCents: 3000,
    });
  });

  it("arredonda km e centavos", () => {
    const result = travelTotalCents({ distanceKm: 3.3333, rateCentsPerKm: 199.6, roundTrip: false });
    expect(result.billableKm).toBe(3.333);
    expect(result.totalCents).toBe(667);
  });

  it("protege contra distância/valor inválidos e negativos", () => {
    expect(travelTotalCents({ distanceKm: -5, rateCentsPerKm: 300, roundTrip: false })).toEqual({
      billableKm: 0,
      totalCents: 0,
    });
    expect(travelTotalCents({ distanceKm: Number.NaN, rateCentsPerKm: 300, roundTrip: true })).toEqual({
      billableKm: 0,
      totalCents: 0,
    });
    expect(travelTotalCents({ distanceKm: 10, rateCentsPerKm: -300, roundTrip: false })).toEqual({
      billableKm: 10,
      totalCents: 0,
    });
    expect(travelTotalCents({ distanceKm: 10, rateCentsPerKm: Number.NaN, roundTrip: false })).toEqual({
      billableKm: 10,
      totalCents: 0,
    });
  });
});

describe("expiração é derivada", () => {
  const past = "2026-01-01T12:00:00.000Z";
  const future = "2026-02-01T12:00:00.000Z";

  it("enviado com validade vencida expira", () => {
    expect(isQuoteExpired({ validUntil: past, status: "enviado" }, NOW)).toBe(true);
  });

  it("aprovado e recusado nunca expiram", () => {
    expect(isQuoteExpired({ validUntil: past, status: "aprovado" }, NOW)).toBe(false);
    expect(isQuoteExpired({ validUntil: past, status: "recusado" }, NOW)).toBe(false);
  });

  it("rascunho com validade vencida conta como expirado na checagem bruta", () => {
    expect(isQuoteExpired({ validUntil: past, status: "rascunho" }, NOW)).toBe(true);
  });

  it("validade futura ou exatamente agora não expira", () => {
    expect(isQuoteExpired({ validUntil: future, status: "enviado" }, NOW)).toBe(false);
    expect(isQuoteExpired({ validUntil: NOW.toISOString(), status: "enviado" }, NOW)).toBe(false);
  });

  it("effectiveQuoteStatus promove enviado vencido para expirado", () => {
    expect(effectiveQuoteStatus({ validUntil: past, status: "enviado" }, NOW)).toBe("expirado");
    expect(effectiveQuoteStatus({ validUntil: future, status: "enviado" }, NOW)).toBe("enviado");
  });

  it("effectiveQuoteStatus não inventa expiração para outros estados", () => {
    const cases: Array<[QuoteStatus, QuoteStatus]> = [
      ["aprovado", "aprovado"],
      ["recusado", "recusado"],
      ["rascunho", "rascunho"],
      ["expirado", "expirado"],
    ];
    for (const [input, output] of cases) {
      expect(effectiveQuoteStatus({ validUntil: past, status: input }, NOW)).toBe(output);
    }
  });
});

describe("rótulos e link público", () => {
  it("numera orçamento e OS com zero à esquerda", () => {
    expect(quoteNumberLabel(1)).toBe("ORC-0001");
    expect(quoteNumberLabel(1005)).toBe("ORC-1005");
    expect(quoteNumberLabel(123456)).toBe("ORC-123456");
    expect(workOrderNumberLabel(1)).toBe("OS-0001");
    expect(workOrderNumberLabel(2101)).toBe("OS-2101");
  });

  it("remove barra final da base URL", () => {
    expect(publicQuoteUrl("abc123", "http://localhost:3000/")).toBe(
      "http://localhost:3000/orcamento/abc123",
    );
    expect(publicQuoteUrl("abc123", "https://lavo.com.br")).toBe(
      "https://lavo.com.br/orcamento/abc123",
    );
  });

  it("usa NEXT_PUBLIC_APP_URL como base padrão", () => {
    expect(publicQuoteUrl("tok")).toBe("http://localhost:3001/orcamento/tok");
  });

  it("preserva o domínio com acento (lavô.com) nas URLs públicas", () => {
    expect(publicAppUrl("https://lavô.com")).toBe("https://lavô.com");
    expect(publicQuoteUrl("tok", "https://lavô.com")).toBe("https://lavô.com/orcamento/tok");
  });

  it("mantém o punycode quando a env vem em ASCII e cai no fallback quando inválida", () => {
    expect(publicAppUrl("https://xn--lav-mna.com")).toBe("https://xn--lav-mna.com");
    expect(publicAppUrl("valor-invalido")).toBe("http://localhost:3001");
  });
});

describe("mensagem de WhatsApp", () => {
  const saved = process.env.NEXT_PUBLIC_APP_URL;

  afterEach(() => {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = saved;
  });

  it("cumprimenta pelo primeiro nome e inclui número, total, validade e link", () => {
    const message = whatsappMessage({
      customerName: "Ana Martins",
      number: 1005,
      totalCents: 123456,
      validUntil: "2026-01-20T12:00:00.000Z",
      url: "https://lavo.com.br/orcamento/tok",
    });
    const normalized = message.replace(/\u00A0/g, " ");

    expect(normalized.startsWith("Olá, Ana! Tudo bem?")).toBe(true);
    expect(normalized).toContain("Segue o orçamento ORC-1005 da Lavô: R$ 1.234,56.");
    expect(normalized).toMatch(/Validade: \d{2}\/01\/2026\./);
    expect(normalized).toContain("Você pode revisar e aprovar por aqui: https://lavo.com.br/orcamento/tok");
    expect(normalized.split("\n")).toHaveLength(6);
    expect(normalized).not.toContain("Martins");
  });

  it("funciona com nome de uma palavra", () => {
    const normalized = whatsappMessage({
      customerName: "Rafael",
      number: 1,
      totalCents: 0,
      validUntil: "2026-01-20T12:00:00.000Z",
      url: "https://x.test/orcamento/1",
    }).replace(/\u00A0/g, " ");
    expect(normalized).toContain("Olá, Rafael! Tudo bem?");
    expect(normalized).toContain("R$ 0,00");
  });

  it("fallback de URL pública quando a env não existe", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(publicQuoteUrl("tok")).toBe("http://localhost:3000/orcamento/tok");
  });
});

describe("configuração de status do orçamento", () => {
  it("todo status tem rótulo e tom", () => {
    const statuses: QuoteStatus[] = ["rascunho", "enviado", "aprovado", "recusado", "expirado"];
    for (const status of statuses) {
      expect(QUOTE_STATUS_CONFIG[status].label.length).toBeGreaterThan(0);
      expect(QUOTE_STATUS_CONFIG[status].tone.length).toBeGreaterThan(0);
    }
    expect(QUOTE_STATUS_CONFIG.expirado.tone).toBe("warning");
    expect(QUOTE_STATUS_CONFIG.recusado.tone).toBe("danger");
  });
});
