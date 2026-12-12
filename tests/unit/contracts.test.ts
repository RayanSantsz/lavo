// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  addMonths,
  contractMonthlyCents,
  nextVisitDate,
  periodKey,
  visitsPerYear,
} from "@/domain/contracts";

describe("recorrência de contratos", () => {
  it("soma meses preservando o dia quando possível", () => {
    expect(addMonths(new Date(2026, 0, 15), 1).toISOString().slice(0, 10)).toBe("2026-02-15");
    expect(addMonths(new Date(2026, 0, 31), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonths(new Date(2024, 0, 31), 1).toISOString().slice(0, 10)).toBe("2024-02-29");
    expect(addMonths(new Date(2026, 10, 30), 3).toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("calcula a próxima visita conforme a frequência", () => {
    const start = new Date(2026, 0, 10);
    expect(nextVisitDate(start, "mensal").toISOString().slice(0, 10)).toBe("2026-02-10");
    expect(nextVisitDate(start, "trimestral").toISOString().slice(0, 10)).toBe("2026-04-10");
    expect(nextVisitDate(start, "semestral").toISOString().slice(0, 10)).toBe("2026-07-10");
    expect(nextVisitDate(start, "anual").toISOString().slice(0, 10)).toBe("2027-01-10");
  });

  it("deriva a quantidade de visitas por ano", () => {
    expect(visitsPerYear("mensal")).toBe(12);
    expect(visitsPerYear("bimestral")).toBe(6);
    expect(visitsPerYear("trimestral")).toBe(4);
    expect(visitsPerYear("semestral")).toBe(2);
    expect(visitsPerYear("anual")).toBe(1);
  });

  it("normaliza a competência mensal", () => {
    expect(periodKey(new Date(2026, 11, 12))).toBe("2026-12");
    expect(periodKey("2027-01-05T12:00:00.000Z")).toMatch(/^2027-01$/);
  });

  it("calcula o equivalente mensal dos três modos de cobrança", () => {
    expect(
      contractMonthlyCents({
        billingMode: "mensal",
        monthlyValueCents: 89000,
        frequency: "mensal",
      }),
    ).toBe(89000);
    expect(
      contractMonthlyCents({
        billingMode: "por_visita",
        perVisitValueCents: 45000,
        frequency: "semestral",
      }),
    ).toBe(7500);
    expect(
      contractMonthlyCents({
        billingMode: "anual",
        perVisitValueCents: 120000,
        frequency: "anual",
      }),
    ).toBe(10000);
  });
});
