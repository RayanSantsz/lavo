// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  addDays,
  dateKey,
  firstName,
  formatBRL,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatNumber,
  formatRelative,
  formatTime,
  formatVariation,
  formatWeekday,
  greeting,
  initials,
  isSameDay,
  isToday,
  monthKey,
} from "@/lib/format";

/** Intl usa espaço não separável (U+00A0) depois de "R$". */
const plain = (value: string) => value.replace(/\u00A0/g, " ");

describe("formatBRL", () => {
  it("formata centavos inteiros como reais", () => {
    expect(plain(formatBRL(123456))).toBe("R$ 1.234,56");
    expect(plain(formatBRL(100))).toBe("R$ 1,00");
    expect(plain(formatBRL(0))).toBe("R$ 0,00");
    expect(plain(formatBRL(5))).toBe("R$ 0,05");
  });

  it("arredonda centavos fracionários e protege contra não finitos", () => {
    expect(plain(formatBRL(1234.4))).toBe("R$ 12,34");
    expect(plain(formatBRL(1234.6))).toBe("R$ 12,35");
    expect(plain(formatBRL(Number.NaN))).toBe("R$ 0,00");
    expect(plain(formatBRL(Number.POSITIVE_INFINITY))).toBe("R$ 0,00");
  });

  it("modo compacto só remove centavos quando o valor é redondo", () => {
    expect(plain(formatBRL(120000, { compact: true }))).toBe("R$ 1.200");
    expect(plain(formatBRL(0, { compact: true }))).toBe("R$ 0");
    expect(plain(formatBRL(123456, { compact: true }))).toBe("R$ 1.234,56");
  });
});

describe("formatNumber e formatVariation", () => {
  it("formata números com a quantidade pedida de casas", () => {
    expect(formatNumber(1234567.891, 2)).toBe("1.234.567,89");
    expect(formatNumber(42)).toBe("42");
  });

  it("variação percentual tem uma casa e sinal explícito", () => {
    expect(formatVariation(110, 100)).toBe("+10,0%");
    expect(formatVariation(95, 100)).toBe("-5,0%");
    expect(formatVariation(100, 100)).toBe("0,0%");
    expect(formatVariation(107.5, 100)).toBe("+7,5%");
    expect(formatVariation(96.8, 100)).toBe("-3,2%");
  });

  it("não inventa variação sem base positiva anterior", () => {
    expect(formatVariation(100, 0)).toBeNull();
    expect(formatVariation(100, -10)).toBeNull();
  });
});

describe("datas no fuso de São Paulo", () => {
  it("formata dd/MM/yyyy", () => {
    expect(formatDate("2026-01-01T12:00:00.000Z")).toBe("01/01/2026");
    expect(formatDate(new Date("2026-12-25T15:00:00.000Z"))).toBe("25/12/2026");
    expect(formatDate("data-invalida")).toBe("—");
  });

  it("dia e mês abreviado", () => {
    expect(formatDayMonth("2026-01-15T12:00:00.000Z")).toBe("15 de jan");
    expect(formatDayMonth("invalida")).toBe("—");
  });

  it("dia da semana em português", () => {
    expect(formatWeekday("2026-01-15T12:00:00.000Z")).toBe("quinta-feira");
  });

  it("hora em 24h no fuso de SP", () => {
    expect(formatTime("2026-01-01T12:00:00.000Z")).toBe("09:00");
    expect(formatTime("2026-01-01T03:00:00.000Z")).toBe("00:00");
    expect(formatTime("invalida")).toBe("—");
  });

  it("data e hora juntas", () => {
    expect(formatDateTime("2026-01-01T12:00:00.000Z")).toBe("01/01/2026 · 09:00");
  });

  it("dateKey vira o dia anterior quando o UTC ainda é o dia seguinte", () => {
    expect(dateKey("2026-01-01T02:00:00.000Z")).toBe("2025-12-31");
    expect(dateKey("2026-01-01T03:00:00.000Z")).toBe("2026-01-01");
    expect(monthKey("2026-01-01T02:00:00.000Z")).toBe("2025-12");
  });

  it("isToday e isSameDay respeitam o fuso", () => {
    expect(isToday(new Date())).toBe(true);
    expect(isToday("2020-01-01T12:00:00.000Z")).toBe(false);
    expect(isSameDay("2026-01-15T12:00:00.000Z", "2026-01-16T02:00:00.000Z")).toBe(true);
    expect(isSameDay("2026-01-15T12:00:00.000Z", "2026-01-16T03:00:00.000Z")).toBe(false);
  });

  it("addDays soma dias corridos", () => {
    expect(addDays("2026-01-01T12:00:00.000Z", 3).toISOString()).toBe("2026-01-04T12:00:00.000Z");
    expect(addDays(new Date("2026-01-31T12:00:00.000Z"), -1).toISOString()).toBe(
      "2026-01-30T12:00:00.000Z",
    );
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-01-10T12:00:00.000Z");
  const before = (ms: number) => new Date(now.getTime() - ms);

  it("descreve segundos como agora mesmo", () => {
    expect(formatRelative(before(10_000), now)).toBe("agora mesmo");
  });

  it("descreve minutos", () => {
    expect(formatRelative(before(60_000), now)).toBe("há 1 minuto");
    expect(formatRelative(before(5 * 60_000), now)).toBe("há 5 minutos");
  });

  it("descreve horas", () => {
    expect(formatRelative(before(3_600_000), now)).toBe("há 1 hora");
    expect(formatRelative(before(2 * 3_600_000), now)).toBe("há 2 horas");
    expect(formatRelative(before(20 * 3_600_000), now)).toBe("há 20 horas");
  });

  it("descreve dias", () => {
    expect(formatRelative(before(86_400_000), now)).toBe("há 1 dia");
    expect(formatRelative(before(3 * 86_400_000), now)).toBe("há 3 dias");
    expect(formatRelative(before(29 * 86_400_000), now)).toBe("há 29 dias");
  });

  it("acima de 30 dias mostra a data absoluta", () => {
    expect(formatRelative(before(45 * 86_400_000), now)).toBe("em 26/11/2025");
  });
});

describe("saudações", () => {
  it("escolhe bom dia, boa tarde ou boa noite pelo horário de SP", () => {
    // 10h, 12h, 15h, 18h e 00h em São Paulo (UTC-3)
    expect(greeting(new Date("2026-06-10T13:00:00.000Z"))).toBe("Bom dia");
    expect(greeting(new Date("2026-06-10T15:00:00.000Z"))).toBe("Boa tarde");
    expect(greeting(new Date("2026-06-10T18:00:00.000Z"))).toBe("Boa tarde");
    expect(greeting(new Date("2026-06-10T21:00:00.000Z"))).toBe("Boa noite");
    expect(greeting(new Date("2026-06-10T03:00:00.000Z"))).toBe("Bom dia");
    expect(greeting()).toMatch(/^(Bom dia|Boa tarde|Boa noite)$/);
  });

  it("firstName usa o primeiro nome", () => {
    expect(firstName("Marcos Almeida")).toBe("Marcos");
    expect(firstName("  Ana  Beatriz  ")).toBe("Ana");
    expect(firstName("Rafael")).toBe("Rafael");
  });

  it("initials usa primeira e última inicial", () => {
    expect(initials("Marcos Almeida")).toBe("MA");
    expect(initials("ana beatriz souza")).toBe("AS");
    expect(initials("Rafael")).toBe("R");
    expect(initials("")).toBe("");
  });
});
