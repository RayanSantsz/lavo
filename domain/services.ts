import type { ServiceCategory, ServiceLine } from "@/domain/entities";
import { isClimatizacaoCategory } from "@/domain/work-order/status";

export const SERVICE_LINE_LABEL: Record<ServiceLine, string> = {
  estofados: "Estofados",
  climatizacao: "Ar-condicionado",
};

export const SERVICE_CATEGORY_LABEL: Record<ServiceCategory, string> = {
  lavagem: "Higienização / lavagem",
  reforma: "Reforma",
  impermeabilizacao: "Impermeabilização",
  outro: "Outro",
  diagnostico_ar: "Diagnóstico (ar)",
  higienizacao_ar: "Higienização (ar)",
  manutencao_ar: "Manutenção preventiva (ar)",
  reparo_ar: "Reparo (ar)",
  recarga_gas: "Recarga de gás",
  instalacao_ar: "Instalação (ar)",
};

export const AC_SERVICE_CATEGORIES: ServiceCategory[] = [
  "diagnostico_ar",
  "higienizacao_ar",
  "manutencao_ar",
  "reparo_ar",
  "recarga_gas",
  "instalacao_ar",
];

export function serviceLineForCategory(category: ServiceCategory): ServiceLine {
  return isClimatizacaoCategory(category) ? "climatizacao" : "estofados";
}

export function categoryLabel(category: ServiceCategory) {
  return SERVICE_CATEGORY_LABEL[category];
}
