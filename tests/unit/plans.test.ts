// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PLANS, limitLabel, nextPlan, planFor, planLabel } from "@/domain/plans";
import type { PlanCode } from "@/domain/entities";

describe("catálogo de planos", () => {
  it("tem os três códigos comerciais, sem duplicata", () => {
    expect(PLANS.map((plan) => plan.code)).toEqual(["essencial", "profissional", "escala"]);
    expect(new Set(PLANS.map((plan) => plan.code)).size).toBe(PLANS.length);
  });

  it("preço e limites crescem ao longo da escada", () => {
    for (let index = 1; index < PLANS.length; index += 1) {
      const previous = PLANS[index - 1]!;
      const current = PLANS[index]!;
      expect(current.priceCents).toBeGreaterThan(previous.priceCents);
      expect(current.limits.users).toBeGreaterThan(previous.limits.users);
      expect(current.limits.storageGb).toBeGreaterThan(previous.limits.storageGb);
      // ordens/mês pode empatar no teto "ilimitado" (9999)
      expect(current.limits.workOrdersPerMonth).toBeGreaterThanOrEqual(
        previous.limits.workOrdersPerMonth,
      );
      expect(current.features.length).toBeGreaterThan(0);
      expect(current.name.length).toBeGreaterThan(0);
    }
  });

  it("planFor encontra pelo código e cai no primeiro plano", () => {
    for (const plan of PLANS) {
      expect(planFor(plan.code)).toBe(plan);
    }
    expect(planFor("inexistente" as PlanCode)).toBe(PLANS[0]);
  });

  it("planLabel devolve o nome do plano", () => {
    for (const plan of PLANS) {
      expect(planLabel(plan.code)).toBe(plan.name);
    }
    expect(planLabel("inexistente" as PlanCode)).toBe(PLANS[0]!.name);
  });

  it("nextPlan sobe a escada na ordem do catálogo e para no topo", () => {
    for (let index = 0; index < PLANS.length - 1; index += 1) {
      expect(nextPlan(PLANS[index]!.code)).toBe(PLANS[index + 1]);
    }
    expect(nextPlan(PLANS[PLANS.length - 1]!.code)).toBeNull();
    expect(nextPlan("inexistente" as PlanCode)).toBeNull();
  });

  it("limitLabel traduz o teto ilimitado", () => {
    expect(limitLabel(9999)).toBe("ilimitadas");
    expect(limitLabel(10000)).toBe("ilimitadas");
    expect(limitLabel(9998)).toBe("9998");
    expect(limitLabel(1)).toBe("1");
    expect(limitLabel(100)).toBe("100");
  });
});
