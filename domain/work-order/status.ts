export const WORK_ORDER_STATUSES = [
  "orcada",
  "aprovada",
  "em_lavagem",
  "em_reforma",
  "em_manutencao",
  "pronta",
  "entregue",
  "cancelada",
] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];
export type WorkOrderDisplayStatus = WorkOrderStatus | "atrasada";

export const WORK_ORDER_STAGES = [
  "recebido",
  "higienizacao",
  "reforma",
  "secagem",
  "entrega",
  "diagnostico",
  "execucao",
  "teste",
] as const;
export type WorkOrderStage = (typeof WORK_ORDER_STAGES)[number];

export type StatusTone = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

export interface StatusConfig {
  label: string;
  tone: StatusTone;
  description: string;
}

export const STATUS_CONFIG: Record<WorkOrderDisplayStatus, StatusConfig> = {
  orcada: {
    label: "Orçada",
    tone: "info",
    description: "Aguardando aprovação do cliente.",
  },
  aprovada: {
    label: "Aprovada",
    tone: "accent",
    description: "Aprovada e aguardando início da produção.",
  },
  em_lavagem: {
    label: "Em lavagem",
    tone: "info",
    description: "Higienização em andamento.",
  },
  em_reforma: {
    label: "Em reforma",
    tone: "warning",
    description: "Reforma em andamento.",
  },
  em_manutencao: {
    label: "Em manutenção",
    tone: "warning",
    description: "Diagnóstico, higienização ou reparo de climatização em andamento.",
  },
  pronta: {
    label: "Pronta",
    tone: "success",
    description: "Produção concluída, aguardando entrega.",
  },
  entregue: {
    label: "Entregue",
    tone: "neutral",
    description: "Entregue ao cliente.",
  },
  atrasada: {
    label: "Atrasada",
    tone: "danger",
    description: "Prazo vencido e produção não concluída.",
  },
  cancelada: {
    label: "Cancelada",
    tone: "neutral",
    description: "Ordem de serviço cancelada.",
  },
};

export const STAGE_CONFIG: Record<WorkOrderStage, { label: string; description: string }> = {
  recebido: {
    label: "Recebido",
    description: "Peça coletada e conferida na empresa.",
  },
  higienizacao: {
    label: "Higienização",
    description: "Lavagem, extração e secagem inicial.",
  },
  reforma: {
    label: "Reforma",
    description: "Troca de espuma, tecido ou estrutura.",
  },
  secagem: {
    label: "Secagem",
    description: "Secagem final e acabamento.",
  },
  entrega: {
    label: "Entrega",
    description: "Peça pronta para entrega ao cliente.",
  },
  diagnostico: {
    label: "Diagnóstico",
    description: "Avaliação técnica do equipamento e definição do reparo.",
  },
  execucao: {
    label: "Execução",
    description: "Higienização, manutenção preventiva ou reparo em andamento.",
  },
  teste: {
    label: "Teste e liberação",
    description: "Testes de funcionamento, estanqueidade e liberação do equipamento.",
  },
};

export const STAGE_INDEX: Record<WorkOrderStage, number> = {
  recebido: 0,
  higienizacao: 1,
  reforma: 2,
  secagem: 3,
  entrega: 4,
  diagnostico: 5,
  execucao: 6,
  teste: 7,
};

const TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  orcada: ["aprovada", "cancelada"],
  aprovada: ["em_lavagem", "em_reforma", "em_manutencao", "cancelada"],
  em_lavagem: ["em_reforma", "pronta", "cancelada"],
  em_reforma: ["em_lavagem", "pronta", "cancelada"],
  em_manutencao: ["pronta", "cancelada"],
  pronta: ["entregue"],
  entregue: [],
  cancelada: [],
};

export const CANCELLABLE_STATUSES: WorkOrderStatus[] = [
  "orcada",
  "aprovada",
  "em_lavagem",
  "em_reforma",
  "em_manutencao",
];

/** Status que representam produção em andamento (para SLA e dashboard). */
export function isActiveStatus(status: WorkOrderStatus) {
  return (
    status === "orcada" ||
    status === "aprovada" ||
    status === "em_lavagem" ||
    status === "em_reforma" ||
    status === "em_manutencao"
  );
}

export function isProductionStatus(status: WorkOrderStatus) {
  return status === "em_lavagem" || status === "em_reforma" || status === "em_manutencao";
}

export function canTransition(from: WorkOrderStatus, to: WorkOrderStatus) {
  return TRANSITIONS[from].includes(to);
}

export function allowedTransitions(from: WorkOrderStatus) {
  return TRANSITIONS[from];
}

export function canCancel(status: WorkOrderStatus) {
  return CANCELLABLE_STATUSES.includes(status);
}

/**
 * Atrasada é derivado, nunca gravado: prazo vencido e OS fora de
 * Pronta/Entregue/Cancelada.
 */
export function isOverdue(
  deadline: string | Date | null | undefined,
  status: WorkOrderStatus,
  now: Date = new Date(),
) {
  if (!deadline) return false;
  if (status === "pronta" || status === "entregue" || status === "cancelada") return false;
  const time = deadline instanceof Date ? deadline.getTime() : new Date(deadline).getTime();
  if (Number.isNaN(time)) return false;
  return time < now.getTime();
}

export function displayStatus(
  status: WorkOrderStatus,
  deadline: string | Date | null | undefined,
  now: Date = new Date(),
): WorkOrderDisplayStatus {
  return isOverdue(deadline, status, now) ? "atrasada" : status;
}

export interface StageAwareItem {
  stage: WorkOrderStage;
  services: string[];
  line?: import("@/domain/entities").ServiceLine;
}

const CLIMATIZACAO_CATEGORIES = [
  "diagnostico_ar",
  "higienizacao_ar",
  "manutencao_ar",
  "reparo_ar",
  "recarga_gas",
  "instalacao_ar",
] as const;

export function isClimatizacaoCategory(service: string) {
  return (CLIMATIZACAO_CATEGORIES as readonly string[]).includes(service);
}

/** Linha efetiva do item: explícita quando existe, inferida pelas categorias. */
export function lineForServices(
  services: string[],
  line?: import("@/domain/entities").ServiceLine,
): import("@/domain/entities").ServiceLine {
  if (line) return line;
  return services.some(isClimatizacaoCategory) ? "climatizacao" : "estofados";
}

function lineOfItem(item: StageAwareItem) {
  return lineForServices(item.services, item.line);
}

const AC_DIAGNOSIS = new Set(["diagnostico_ar", "reparo_ar", "instalacao_ar", "recarga_gas"]);
const AC_EXECUTION = new Set([
  "higienizacao_ar",
  "manutencao_ar",
  "reparo_ar",
  "recarga_gas",
  "instalacao_ar",
  "outro",
]);

/** Quantidade histórica de etapas dos estofados (mantém o progresso existente). */
const ESTOFADO_STAGE_COUNT = 5;

/** Sequência de etapas aplicável ao item, pulando ramos não contratados. */
export function stageSequenceFor(
  services: string[],
  line?: import("@/domain/entities").ServiceLine,
): WorkOrderStage[] {
  if (lineForServices(services, line) === "climatizacao") {
    const hasDiagnosis = services.some((service) => AC_DIAGNOSIS.has(service));
    const hasExecution = services.some((service) => AC_EXECUTION.has(service));
    const sequence: WorkOrderStage[] = ["recebido"];
    if (hasDiagnosis) sequence.push("diagnostico");
    if (hasExecution) sequence.push("execucao", "teste");
    sequence.push("entrega");
    return sequence;
  }

  const hasLavagem = services.includes("lavagem") || services.includes("impermeabilizacao");
  const hasReforma = services.includes("reforma");
  const sequence: WorkOrderStage[] = ["recebido"];
  if (hasLavagem) sequence.push("higienizacao");
  if (hasReforma) sequence.push("reforma");
  sequence.push("secagem", "entrega");
  return sequence;
}

export function nextStageForItem(item: StageAwareItem): WorkOrderStage | null {
  const sequence = stageSequenceFor(item.services, item.line);
  const index = sequence.indexOf(item.stage);
  if (index === -1) return sequence[0] ?? null;
  return sequence[index + 1] ?? null;
}

/**
 * Status macro calculado a partir dos itens. Climatização usa o próprio fluxo;
 * estofados mantém exatamente as regras históricas.
 */
export function computeMacroStatus(
  items: StageAwareItem[],
  fallback: WorkOrderStatus,
): WorkOrderStatus {
  if (fallback === "cancelada" || fallback === "entregue" || fallback === "pronta") return fallback;
  if (items.length === 0) return fallback;

  if (items.some((item) => lineOfItem(item) === "climatizacao")) {
    if (items.every((item) => item.stage === "entrega")) return "pronta";
    if (items.some((item) => item.stage === "diagnostico" || item.stage === "execucao" || item.stage === "teste")) {
      return "em_manutencao";
    }
    if (items.some((item) => item.stage === "recebido")) return fallback === "orcada" ? "orcada" : "aprovada";
    return fallback;
  }

  if (items.every((item) => item.stage === "entrega")) return "pronta";

  const stages = new Set(items.map((item) => item.stage));
  if (stages.has("higienizacao")) return "em_lavagem";
  if (stages.has("reforma")) return "em_reforma";
  if (stages.has("secagem")) {
    const onlyReforma = items.every(
      (item) => item.stage !== "secagem" || (item.services.includes("reforma") && !item.services.includes("lavagem")),
    );
    return onlyReforma ? "em_reforma" : "em_lavagem";
  }
  if (stages.has("recebido")) return fallback === "orcada" ? "orcada" : "aprovada";
  return fallback;
}

function itemProgress(item: StageAwareItem) {
  if (lineOfItem(item) === "climatizacao") {
    const sequence = stageSequenceFor(item.services, item.line);
    const index = Math.max(0, sequence.indexOf(item.stage));
    return Math.round(((index + 1) / sequence.length) * 100);
  }
  return Math.round(((STAGE_INDEX[item.stage] + 1) / ESTOFADO_STAGE_COUNT) * 100);
}

/** Progresso 0–100 considerando a etapa mais atrasada entre os itens. */
export function productionProgress(items: StageAwareItem[]) {
  if (items.length === 0) return 0;
  return Math.min(...items.map(itemProgress));
}

export function stepperStageFor(item: StageAwareItem): WorkOrderStage {
  return item.stage;
}

export function stagesText(items: StageAwareItem[]) {
  if (items.length === 0) return "Sem etapas registradas";
  const ac = items.some((item) => lineOfItem(item) === "climatizacao");
  if (ac) {
    let best = { index: Number.POSITIVE_INFINITY, total: 0, stage: "recebido" as WorkOrderStage };
    for (const item of items) {
      const sequence = stageSequenceFor(item.services, item.line);
      const index = Math.max(0, sequence.indexOf(item.stage));
      if (index < best.index) best = { index, total: sequence.length, stage: item.stage };
    }
    const stage = best.stage ?? "recebido";
    return `Etapa ${best.index + 1} de ${best.total}: ${STAGE_CONFIG[stage].label}`;
  }
  const minIndex = Math.min(...items.map((item) => STAGE_INDEX[item.stage]));
  const stage = WORK_ORDER_STAGES[minIndex] ?? "recebido";
  return `Etapa ${minIndex + 1} de ${ESTOFADO_STAGE_COUNT}: ${STAGE_CONFIG[stage].label}`;
}
