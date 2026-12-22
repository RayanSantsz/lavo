import type { ServiceCategory } from "@/shared/domain/servicos";
import type { ChecklistEntry } from "./entities";

type TemplateItem = { key: string; label: string };

const DIAGNOSTICO: TemplateItem[] = [
  { key: "avaliacao", label: "Avaliação inicial do equipamento" },
  { key: "falha", label: "Falha identificada e registrada" },
  { key: "orcamento", label: "Escopo do reparo definido" },
];

const HIGIENIZACAO: TemplateItem[] = [
  { key: "ambiente-protegido", label: "Ambiente protegido" },
  { key: "energia-desligada", label: "Energia desligada" },
  { key: "filtros", label: "Filtros removidos e lavados" },
  { key: "evaporador", label: "Evaporador higienizado" },
  { key: "condensador", label: "Condensador higienizado" },
  { key: "bandeja-dreno", label: "Bandeja e dreno limpos e desobstruídos" },
  { key: "turbina", label: "Turbina e carenagem higienizadas" },
  { key: "remontagem", label: "Equipamento remontado" },
  { key: "teste-vazao", label: "Teste de vazão e estanqueidade" },
];

const PREVENTIVA: TemplateItem[] = [
  { key: "pressoes", label: "Pressões de sucção e descarga" },
  { key: "superaquecimento", label: "Superaquecimento / subarrefecimento" },
  { key: "corrente", label: "Corrente e tensão" },
  { key: "capacitores", label: "Capacitores e contatos" },
  { key: "conexoes", label: "Conexões elétricas e isolamento" },
  { key: "dreno", label: "Dreno e bandeja" },
  { key: "ruido", label: "Ruído e vibração" },
  { key: "delta-t", label: "Delta T / capacidade" },
  { key: "limpeza", label: "Limpeza de filtros e serpentinas" },
  { key: "teste-final", label: "Teste final de funcionamento" },
];

const REPARO: TemplateItem[] = [
  { key: "diagnostico", label: "Diagnóstico da falha" },
  { key: "peca", label: "Peça substituída" },
  { key: "vacuo", label: "Vácuo no sistema" },
  { key: "recarga", label: "Recarga de gás" },
  { key: "estanqueidade", label: "Teste de estanqueidade" },
  { key: "eletrica", label: "Teste elétrico" },
  { key: "termica", label: "Teste térmico" },
];

const INSTALACAO: TemplateItem[] = [
  { key: "suporte", label: "Suporte fixado" },
  { key: "tubulacao", label: "Tubulação e isolamento" },
  { key: "vacuo", label: "Vácuo no sistema" },
  { key: "carga", label: "Carga de gás" },
  { key: "dreno", label: "Dreno instalado" },
  { key: "eletrica", label: "Ligação elétrica" },
  { key: "teste", label: "Teste de funcionamento" },
];

const TEMPLATES: Partial<Record<ServiceCategory, TemplateItem[]>> = {
  diagnostico_ar: DIAGNOSTICO,
  higienizacao_ar: HIGIENIZACAO,
  manutencao_ar: PREVENTIVA,
  reparo_ar: REPARO,
  recarga_gas: REPARO,
  instalacao_ar: INSTALACAO,
};

/** Checklist consolidado para os serviços de climatização contratados. */
export function checklistForServices(services: string[]): ChecklistEntry[] {
  const entries = new Map<string, ChecklistEntry>();
  for (const service of services) {
    const template = TEMPLATES[service as ServiceCategory];
    if (!template) continue;
    for (const item of template) {
      if (!entries.has(item.key)) {
        entries.set(item.key, { key: item.key, label: item.label, done: false });
      }
    }
  }
  return [...entries.values()];
}

export const MEASUREMENT_FIELDS = [
  { key: "pressaoSucao", label: "Pressão de sucção", unit: "psi" },
  { key: "pressaoDescarga", label: "Pressão de descarga", unit: "psi" },
  { key: "corrente", label: "Corrente", unit: "A" },
  { key: "tensao", label: "Tensão", unit: "V" },
  { key: "deltaT", label: "Delta T", unit: "°C" },
] as const;

export type MeasurementKey = (typeof MEASUREMENT_FIELDS)[number]["key"];

export function checklistProgress(checklist?: ChecklistEntry[]) {
  if (!checklist || checklist.length === 0) return 0;
  return Math.round((checklist.filter((entry) => entry.done).length / checklist.length) * 100);
}

export function isChecklistComplete(checklist?: ChecklistEntry[]) {
  return !checklist || checklist.length === 0 || checklist.every((entry) => entry.done);
}
