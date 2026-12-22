/** Linhas de serviço e categorias do catálogo Lavô (estofados + ar-condicionado). */

export type ServiceLine = "estofados" | "climatizacao";

export const SERVICE_CATEGORIES = [
  "lavagem",
  "reforma",
  "impermeabilizacao",
  "outro",
  "diagnostico_ar",
  "higienizacao_ar",
  "manutencao_ar",
  "reparo_ar",
  "recarga_gas",
  "instalacao_ar",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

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

export function isClimatizacaoCategory(service: string): boolean {
  return (AC_SERVICE_CATEGORIES as readonly string[]).includes(service);
}

/** Linha efetiva do item: explícita quando existe, inferida pelas categorias. */
export function lineForServices(services: string[], line?: ServiceLine): ServiceLine {
  if (line) return line;
  return services.some(isClimatizacaoCategory) ? "climatizacao" : "estofados";
}

export function serviceLineForCategory(category: ServiceCategory): ServiceLine {
  return isClimatizacaoCategory(category) ? "climatizacao" : "estofados";
}

export function categoryLabel(category: ServiceCategory) {
  return SERVICE_CATEGORY_LABEL[category];
}
