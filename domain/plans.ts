import type { Plan, PlanCode } from "@/domain/entities";

export const PLANS: Plan[] = [
  {
    code: "essencial",
    name: "Solo",
    priceCents: 5900,
    limits: { users: 1, workOrdersPerMonth: 100, storageGb: 5 },
    features: ["1 usuário", "100 ordens/mês", "Clientes e agenda", "Orçamento por link"],
  },
  {
    code: "profissional",
    name: "Equipe",
    priceCents: 11900,
    limits: { users: 5, workOrdersPerMonth: 9999, storageGb: 20 },
    features: ["5 usuários", "Ordens ilimitadas", "Rotas e WhatsApp", "Estoque e financeiro"],
  },
  {
    code: "escala",
    name: "Pro",
    priceCents: 21900,
    limits: { users: 15, workOrdersPerMonth: 9999, storageGb: 80 },
    features: ["15 usuários", "Múltiplas unidades", "Relatórios avançados", "Integrações"],
  },
];

export function planFor(code: PlanCode) {
  return PLANS.find((plan) => plan.code === code) ?? PLANS[0]!;
}

export function planLabel(code: PlanCode) {
  return planFor(code).name;
}

export function limitLabel(value: number) {
  return value >= 9999 ? "ilimitadas" : String(value);
}

/** Próximo plano na escada comercial, se existir. */
export function nextPlan(code: PlanCode) {
  const index = PLANS.findIndex((plan) => plan.code === code);
  return index >= 0 ? (PLANS[index + 1] ?? null) : null;
}
