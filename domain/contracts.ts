import type {
  MaintenanceBillingMode,
  MaintenanceContractStatus,
  MaintenanceFrequency,
  MaintenanceVisitStatus,
} from "@/domain/entities";

export const FREQUENCY_LABEL: Record<MaintenanceFrequency, string> = {
  mensal: "Mensal",
  bimestral: "Bimestral",
  trimestral: "Trimestral",
  semestral: "Semestral",
  anual: "Anual",
};

export const FREQUENCY_MONTHS: Record<MaintenanceFrequency, number> = {
  mensal: 1,
  bimestral: 2,
  trimestral: 3,
  semestral: 6,
  anual: 12,
};

export const CONTRACT_STATUS_LABEL: Record<MaintenanceContractStatus, string> = {
  ativa: "Ativo",
  suspensa: "Suspenso",
  encerrada: "Encerrado",
};

export const BILLING_MODE_LABEL: Record<MaintenanceBillingMode, string> = {
  mensal: "Mensal",
  por_visita: "Por visita",
  anual: "Anual",
};

export const VISIT_STATUS_LABEL: Record<MaintenanceVisitStatus, string> = {
  prevista: "Prevista",
  agendada: "Agendada",
  concluida: "Concluída",
  atrasada: "Atrasada",
  cancelada: "Cancelada",
};

export const EQUIPMENT_TYPE_LABEL = {
  split_hi_wall: "Split hi-wall",
  split_piso_teto: "Split piso-teto",
  cassete: "Cassete",
  janela: "Janela",
  multi_split: "Multi-split",
  portatil: "Portátil",
  outro: "Outro",
} as const;

export const EQUIPMENT_STATUS_LABEL = {
  ativo: "Ativo",
  manutencao: "Em manutenção",
  inativo: "Inativo",
} as const;

/** Soma meses preservando o dia quando possível (31/01 + 1 mês = 28/02). */
export function addMonths(date: Date, months: number) {
  const day = date.getDate();
  const target = new Date(date);
  target.setDate(1);
  target.setMonth(target.getMonth() + months);
  const daysInMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, daysInMonth));
  return target;
}

export function nextVisitDate(from: Date | string, frequency: MaintenanceFrequency) {
  return addMonths(new Date(from), FREQUENCY_MONTHS[frequency]);
}

/** Quantidade de visitas previstas em um ano contratual. */
export function visitsPerYear(frequency: MaintenanceFrequency) {
  return Math.round(12 / FREQUENCY_MONTHS[frequency]);
}

export function periodKey(date: Date | string) {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
}

export function contractValueCents(contract: {
  billingMode: MaintenanceBillingMode;
  monthlyValueCents?: number;
  perVisitValueCents?: number;
}) {
  if (contract.billingMode === "por_visita") return contract.perVisitValueCents ?? 0;
  if (contract.billingMode === "mensal") return (contract.monthlyValueCents ?? 0) * 12;
  return contract.perVisitValueCents ?? (contract.monthlyValueCents ?? 0) * 12;
}

export function contractMonthlyCents(contract: {
  billingMode: MaintenanceBillingMode;
  monthlyValueCents?: number;
  perVisitValueCents?: number;
  frequency: MaintenanceFrequency;
}) {
  if (contract.billingMode === "mensal") return contract.monthlyValueCents ?? 0;
  if (contract.billingMode === "por_visita") {
    return Math.round(((contract.perVisitValueCents ?? 0) * visitsPerYear(contract.frequency)) / 12);
  }
  return Math.round(contractValueCents(contract) / 12);
}

export function isContractExpiring(contract: { endDate?: string; status: MaintenanceContractStatus }, days = 30) {
  if (contract.status !== "ativa" || !contract.endDate) return false;
  const limit = Date.now() + days * 86_400_000;
  return new Date(contract.endDate).getTime() <= limit;
}
