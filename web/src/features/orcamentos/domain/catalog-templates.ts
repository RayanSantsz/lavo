import type { ServiceLine } from "@/shared/domain/servicos";
import type { ServiceCatalogItem } from "./entities";

export type CatalogTemplateItem = {
  name: string;
  line: ServiceLine;
  category: ServiceCatalogItem["category"];
  basePriceCents: number;
  unit: string;
  estimatedMinutes: number;
};

export const ESTOFADO_CATALOG_TEMPLATE: CatalogTemplateItem[] = [
  { name: "Higienização de sofá 2 lugares", line: "estofados", category: "lavagem", basePriceCents: 18000, unit: "peça", estimatedMinutes: 90 },
  { name: "Higienização de sofá 3 lugares", line: "estofados", category: "lavagem", basePriceCents: 24000, unit: "peça", estimatedMinutes: 120 },
  { name: "Higienização de poltrona", line: "estofados", category: "lavagem", basePriceCents: 12000, unit: "peça", estimatedMinutes: 60 },
  { name: "Higienização de colchão casal", line: "estofados", category: "lavagem", basePriceCents: 22000, unit: "peça", estimatedMinutes: 90 },
  { name: "Impermeabilização de sofá", line: "estofados", category: "impermeabilizacao", basePriceCents: 9000, unit: "peça", estimatedMinutes: 40 },
  { name: "Reforma de espuma", line: "estofados", category: "reforma", basePriceCents: 45000, unit: "peça", estimatedMinutes: 240 },
];

export const AC_CATALOG_TEMPLATE: CatalogTemplateItem[] = [
  { name: "Diagnóstico técnico de ar-condicionado", line: "climatizacao", category: "diagnostico_ar", basePriceCents: 12000, unit: "equipamento", estimatedMinutes: 45 },
  { name: "Higienização de split hi-wall", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 22000, unit: "equipamento", estimatedMinutes: 90 },
  { name: "Higienização de split piso-teto", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 26000, unit: "equipamento", estimatedMinutes: 120 },
  { name: "Higienização de cassete", line: "climatizacao", category: "higienizacao_ar", basePriceCents: 35000, unit: "equipamento", estimatedMinutes: 150 },
  { name: "Manutenção preventiva de split", line: "climatizacao", category: "manutencao_ar", basePriceCents: 18000, unit: "equipamento", estimatedMinutes: 60 },
  { name: "Recarga de gás R32", line: "climatizacao", category: "recarga_gas", basePriceCents: 28000, unit: "equipamento", estimatedMinutes: 90 },
  { name: "Reparo de placa eletrônica", line: "climatizacao", category: "reparo_ar", basePriceCents: 45000, unit: "equipamento", estimatedMinutes: 120 },
  { name: "Instalação de split hi-wall", line: "climatizacao", category: "instalacao_ar", basePriceCents: 40000, unit: "equipamento", estimatedMinutes: 180 },
];

export function catalogTemplateFor(segments: ServiceLine[]): CatalogTemplateItem[] {
  return [
    ...(segments.includes("estofados") ? ESTOFADO_CATALOG_TEMPLATE : []),
    ...(segments.includes("climatizacao") ? AC_CATALOG_TEMPLATE : []),
  ];
}
