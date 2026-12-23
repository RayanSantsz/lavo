import { describe, expect, it } from "vitest";
import {
  STAGE_CONFIG,
  STAGE_INDEX,
  STATUS_CONFIG,
  WORK_ORDER_STAGES,
  WORK_ORDER_STATUSES,
  allowedTransitions,
  canCancel,
  canTransition,
  computeMacroStatus,
  displayStatus,
  isActiveStatus,
  isOverdue,
  isProductionStatus,
  nextStageForItem,
  productionProgress,
  stageSequenceFor,
  stagesText,
  stepperStageFor,
  type StageAwareItem,
  type WorkOrderStatus,
} from "./status";

const PAST = "2026-01-01T12:00:00.000Z";
const NOW = new Date("2026-01-05T12:00:00.000Z");
const FUTURE = "2026-01-10T12:00:00.000Z";

const item = (stage: StageAwareItem["stage"], services: string[] = ["lavagem"]): StageAwareItem => ({
  stage,
  services,
});

describe("transições de status da OS", () => {
  const expected: Record<WorkOrderStatus, WorkOrderStatus[]> = {
    orcada: ["aprovada", "cancelada"],
    aprovada: ["em_lavagem", "em_reforma", "em_manutencao", "cancelada"],
    em_lavagem: ["em_reforma", "pronta", "cancelada"],
    em_reforma: ["em_lavagem", "pronta", "cancelada"],
    em_manutencao: ["pronta", "cancelada"],
    pronta: ["entregue"],
    entregue: [],
    cancelada: [],
  };

  it("allowedTransitions devolve exatamente a matriz declarada", () => {
    for (const status of WORK_ORDER_STATUSES) {
      expect(allowedTransitions(status)).toEqual(expected[status]);
    }
  });

  it("canTransition aceita todas as transições válidas", () => {
    for (const from of WORK_ORDER_STATUSES) {
      for (const to of expected[from]) {
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(true);
      }
    }
  });

  it("canTransition rejeita todas as transições inválidas (produto cartesiano)", () => {
    for (const from of WORK_ORDER_STATUSES) {
      for (const to of WORK_ORDER_STATUSES) {
        const shouldAllow = expected[from].includes(to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(shouldAllow);
      }
    }
  });

  it("entregue e cancelada são estados terminais", () => {
    for (const to of WORK_ORDER_STATUSES) {
      expect(canTransition("entregue", to)).toBe(false);
      expect(canTransition("cancelada", to)).toBe(false);
    }
  });

  it("não permite pular de orçada direto para produção", () => {
    expect(canTransition("orcada", "em_lavagem")).toBe(false);
    expect(canTransition("orcada", "em_reforma")).toBe(false);
    expect(canTransition("orcada", "em_manutencao")).toBe(false);
    expect(canTransition("orcada", "pronta")).toBe(false);
    expect(canTransition("orcada", "entregue")).toBe(false);
  });

  it("canCancel cobre exatamente os estados canceláveis", () => {
    expect(WORK_ORDER_STATUSES.filter((status) => canCancel(status))).toEqual([
      "orcada",
      "aprovada",
      "em_lavagem",
      "em_reforma",
      "em_manutencao",
    ]);
    expect(canCancel("pronta")).toBe(false);
    expect(canCancel("entregue")).toBe(false);
    expect(canCancel("cancelada")).toBe(false);
  });

  it("classifica status ativo e em produção", () => {
    expect(WORK_ORDER_STATUSES.filter((status) => isActiveStatus(status))).toEqual([
      "orcada",
      "aprovada",
      "em_lavagem",
      "em_reforma",
      "em_manutencao",
    ]);
    expect(WORK_ORDER_STATUSES.filter((status) => isProductionStatus(status))).toEqual([
      "em_lavagem",
      "em_reforma",
      "em_manutencao",
    ]);
  });
});

describe("Atrasada é derivada do prazo", () => {
  it("marca como atrasada quando o prazo passou e a produção está aberta", () => {
    expect(isOverdue(PAST, "orcada", NOW)).toBe(true);
    expect(isOverdue(PAST, "aprovada", NOW)).toBe(true);
    expect(isOverdue(PAST, "em_lavagem", NOW)).toBe(true);
    expect(isOverdue(PAST, "em_reforma", NOW)).toBe(true);
    expect(isOverdue(PAST, "em_manutencao", NOW)).toBe(true);
  });

  it("nunca marca pronta, entregue ou cancelada como atrasada", () => {
    expect(isOverdue(PAST, "pronta", NOW)).toBe(false);
    expect(isOverdue(PAST, "entregue", NOW)).toBe(false);
    expect(isOverdue(PAST, "cancelada", NOW)).toBe(false);
  });

  it("prazo futuro, nulo ou inválido não atrasa", () => {
    expect(isOverdue(FUTURE, "em_lavagem", NOW)).toBe(false);
    expect(isOverdue(null, "em_lavagem", NOW)).toBe(false);
    expect(isOverdue(undefined, "em_lavagem", NOW)).toBe(false);
    expect(isOverdue("data-invalida", "em_lavagem", NOW)).toBe(false);
    expect(isOverdue("", "em_lavagem", NOW)).toBe(false);
  });

  it("aceita Date e compara no mesmo instante como não atrasada", () => {
    expect(isOverdue(new Date(PAST), "em_lavagem", NOW)).toBe(true);
    expect(isOverdue(new Date("2026-01-05T12:00:00.000Z"), "em_lavagem", NOW)).toBe(false);
  });

  it("displayStatus troca o rótulo mas mantém o status gravado", () => {
    expect(displayStatus("em_lavagem", PAST, NOW)).toBe("atrasada");
    expect(displayStatus("em_lavagem", FUTURE, NOW)).toBe("em_lavagem");
    expect(displayStatus("pronta", PAST, NOW)).toBe("pronta");
    expect(WORK_ORDER_STATUSES).not.toContain("atrasada");
  });
});

describe("sequência de etapas por item", () => {
  it("lavagem segue recebido → higienização → secagem → entrega", () => {
    expect(stageSequenceFor(["lavagem"])).toEqual(["recebido", "higienizacao", "secagem", "entrega"]);
  });

  it("impermeabilização usa o ramo de higienização", () => {
    expect(stageSequenceFor(["impermeabilizacao"])).toEqual([
      "recebido",
      "higienizacao",
      "secagem",
      "entrega",
    ]);
  });

  it("reforma segue recebido → reforma → secagem → entrega", () => {
    expect(stageSequenceFor(["reforma"])).toEqual(["recebido", "reforma", "secagem", "entrega"]);
  });

  it("lavagem + reforma percorre os dois ramos", () => {
    expect(stageSequenceFor(["lavagem", "reforma"])).toEqual([
      "recebido",
      "higienizacao",
      "reforma",
      "secagem",
      "entrega",
    ]);
  });

  it("serviço 'outro' não cria ramo de produção", () => {
    expect(stageSequenceFor(["outro"])).toEqual(["recebido", "secagem", "entrega"]);
    expect(stageSequenceFor([])).toEqual(["recebido", "secagem", "entrega"]);
  });

  it("higienização de ar segue execução, teste e entrega", () => {
    expect(stageSequenceFor(["higienizacao_ar"])).toEqual(["recebido", "execucao", "teste", "entrega"]);
    expect(stageSequenceFor(["manutencao_ar"])).toEqual(["recebido", "execucao", "teste", "entrega"]);
  });

  it("diagnóstico de ar passa por diagnóstico antes da execução", () => {
    expect(stageSequenceFor(["diagnostico_ar"])).toEqual(["recebido", "diagnostico", "entrega"]);
    expect(stageSequenceFor(["reparo_ar", "recarga_gas"])).toEqual([
      "recebido",
      "diagnostico",
      "execucao",
      "teste",
      "entrega",
    ]);
  });

  it("instalação de ar passa por diagnóstico, execução e teste", () => {
    expect(stageSequenceFor(["instalacao_ar"])).toEqual([
      "recebido",
      "diagnostico",
      "execucao",
      "teste",
      "entrega",
    ]);
  });

  it("linha explícita de climatização vale mesmo para 'outro'", () => {
    expect(stageSequenceFor(["outro"], "climatizacao")).toEqual([
      "recebido",
      "execucao",
      "teste",
      "entrega",
    ]);
  });

  it("nextStageForItem avança a sequência de climatização", () => {
    expect(nextStageForItem(item("recebido", ["higienizacao_ar"]))).toBe("execucao");
    expect(nextStageForItem(item("execucao", ["higienizacao_ar"]))).toBe("teste");
    expect(nextStageForItem(item("teste", ["higienizacao_ar"]))).toBe("entrega");
    expect(nextStageForItem(item("diagnostico", ["diagnostico_ar"]))).toBe("entrega");
  });

  it("nextStageForItem avança na sequência do próprio item", () => {
    expect(nextStageForItem(item("recebido", ["lavagem"]))).toBe("higienizacao");
    expect(nextStageForItem(item("higienizacao", ["lavagem"]))).toBe("secagem");
    expect(nextStageForItem(item("secagem", ["lavagem"]))).toBe("entrega");
    expect(nextStageForItem(item("entrega", ["lavagem"]))).toBeNull();
  });

  it("nextStageForItem pula a reforma quando o item não contrata reforma", () => {
    expect(nextStageForItem(item("higienizacao", ["lavagem"]))).not.toBe("reforma");
    expect(nextStageForItem(item("higienizacao", ["lavagem", "reforma"]))).toBe("reforma");
    expect(nextStageForItem(item("recebido", ["reforma"]))).toBe("reforma");
  });

  it("etapa fora da sequência do item reinicia no recebido", () => {
    expect(nextStageForItem(item("higienizacao", ["reforma"]))).toBe("recebido");
  });

  it("stepperStageFor devolve a etapa atual do item", () => {
    expect(stepperStageFor(item("reforma", ["reforma"]))).toBe("reforma");
  });
});

describe("computeMacroStatus", () => {
  it("respeita estados finais gravados", () => {
    expect(computeMacroStatus([item("higienizacao")], "cancelada")).toBe("cancelada");
    expect(computeMacroStatus([item("higienizacao")], "entregue")).toBe("entregue");
    expect(computeMacroStatus([item("higienizacao")], "pronta")).toBe("pronta");
  });

  it("sem itens mantém o status de fallback", () => {
    expect(computeMacroStatus([], "aprovada")).toBe("aprovada");
    expect(computeMacroStatus([], "orcada")).toBe("orcada");
  });

  it("todos os itens na entrega viram pronta", () => {
    expect(computeMacroStatus([item("entrega"), item("entrega")], "em_lavagem")).toBe("pronta");
  });

  it("higienização em andamento prevalece como em_lavagem", () => {
    expect(computeMacroStatus([item("higienizacao"), item("reforma", ["reforma"])], "aprovada")).toBe(
      "em_lavagem",
    );
  });

  it("reforma em andamento vira em_reforma", () => {
    expect(computeMacroStatus([item("reforma", ["reforma"])], "aprovada")).toBe("em_reforma");
  });

  it("secagem de item só reforma vira em_reforma", () => {
    expect(computeMacroStatus([item("secagem", ["reforma"])], "em_reforma")).toBe("em_reforma");
  });

  it("secagem de item com lavagem vira em_lavagem", () => {
    expect(computeMacroStatus([item("secagem", ["lavagem"])], "aprovada")).toBe("em_lavagem");
  });

  it("secagem de item com lavagem E reforma conta como lavagem", () => {
    expect(computeMacroStatus([item("secagem", ["lavagem", "reforma"])], "aprovada")).toBe(
      "em_lavagem",
    );
  });

  it("mistura de secagem reforma + secagem lavagem vira em_lavagem", () => {
    expect(
      computeMacroStatus([item("secagem", ["reforma"]), item("secagem", ["lavagem"])], "em_reforma"),
    ).toBe("em_lavagem");
  });

  it("itens ainda recebidos preservam orçada quando o fallback é orçada", () => {
    expect(computeMacroStatus([item("recebido")], "orcada")).toBe("orcada");
  });

  it("itens recebidos com fallback aprovada permanecem aprovada", () => {
    expect(computeMacroStatus([item("recebido"), item("recebido")], "aprovada")).toBe("aprovada");
  });

  it("o item mais atrasado define o status macro", () => {
    expect(computeMacroStatus([item("reforma", ["reforma"]), item("entrega")], "aprovada")).toBe(
      "em_reforma",
    );
    expect(computeMacroStatus([item("higienizacao"), item("entrega")], "aprovada")).toBe(
      "em_lavagem",
    );
  });

  it("climatização em execução vira em_manutencao", () => {
    expect(computeMacroStatus([item("execucao", ["higienizacao_ar"])], "aprovada")).toBe(
      "em_manutencao",
    );
    expect(computeMacroStatus([item("diagnostico", ["reparo_ar"])], "aprovada")).toBe(
      "em_manutencao",
    );
    expect(computeMacroStatus([item("teste", ["manutencao_ar"])], "aprovada")).toBe("em_manutencao");
  });

  it("climatização concluída vira pronta", () => {
    expect(computeMacroStatus([item("entrega", ["higienizacao_ar"])], "em_manutencao")).toBe(
      "pronta",
    );
  });

  it("climatização ainda no recebido mantém o fallback", () => {
    expect(computeMacroStatus([item("recebido", ["higienizacao_ar"])], "orcada")).toBe("orcada");
    expect(computeMacroStatus([item("recebido", ["higienizacao_ar"])], "aprovada")).toBe("aprovada");
  });
});

describe("progresso e texto de etapas", () => {
  it("calcula progresso pela etapa mais atrasada", () => {
    expect(productionProgress([])).toBe(0);
    expect(productionProgress([item("recebido")])).toBe(20);
    expect(productionProgress([item("higienizacao")])).toBe(40);
    expect(productionProgress([item("reforma", ["reforma"])])).toBe(60);
    expect(productionProgress([item("secagem")])).toBe(80);
    expect(productionProgress([item("entrega")])).toBe(100);
  });

  it("usa o mínimo entre os itens, não a média", () => {
    expect(productionProgress([item("entrega"), item("higienizacao")])).toBe(40);
    expect(productionProgress([item("secagem"), item("reforma", ["reforma"])])).toBe(60);
  });

  it("progresso de climatização usa a sequência do equipamento", () => {
    expect(productionProgress([item("recebido", ["higienizacao_ar"])])).toBe(25);
    expect(productionProgress([item("execucao", ["higienizacao_ar"])])).toBe(50);
    expect(productionProgress([item("teste", ["higienizacao_ar"])])).toBe(75);
    expect(productionProgress([item("entrega", ["higienizacao_ar"])])).toBe(100);
    expect(productionProgress([item("diagnostico", ["reparo_ar"])])).toBe(40);
  });

  it("stagesText descreve a etapa de climatização", () => {
    expect(stagesText([item("recebido", ["higienizacao_ar"])])).toBe("Etapa 1 de 4: Recebido");
    expect(stagesText([item("execucao", ["higienizacao_ar"])])).toBe("Etapa 2 de 4: Execução");
    expect(stagesText([item("teste", ["higienizacao_ar"])])).toBe(
      "Etapa 3 de 4: Teste e liberação",
    );
    expect(stagesText([item("entrega", ["higienizacao_ar"])])).toBe("Etapa 4 de 4: Entrega");
  });

  it("stagesText descreve a etapa mais atrasada", () => {
    expect(stagesText([])).toBe("Sem etapas registradas");
    expect(stagesText([item("recebido")])).toBe("Etapa 1 de 5: Recebido");
    expect(stagesText([item("higienizacao"), item("entrega")])).toBe(
      "Etapa 2 de 5: Higienização",
    );
    expect(stagesText([item("reforma", ["reforma"])])).toBe("Etapa 3 de 5: Reforma");
    expect(stagesText([item("secagem")])).toBe("Etapa 4 de 5: Secagem");
    expect(stagesText([item("entrega")])).toBe("Etapa 5 de 5: Entrega");
  });
});

describe("configuração de status e etapas", () => {
  it("ordem das etapas e índices são consistentes", () => {
    expect(WORK_ORDER_STAGES).toEqual([
      "recebido",
      "higienizacao",
      "reforma",
      "secagem",
      "entrega",
      "diagnostico",
      "execucao",
      "teste",
    ]);
    WORK_ORDER_STAGES.forEach((stage, index) => {
      expect(STAGE_INDEX[stage]).toBe(index);
      expect(STAGE_CONFIG[stage].label.length).toBeGreaterThan(0);
    });
  });

  it("todo status exibido tem rótulo e tom", () => {
    for (const status of [
      "orcada",
      "aprovada",
      "em_lavagem",
      "em_reforma",
      "em_manutencao",
      "pronta",
      "entregue",
      "cancelada",
      "atrasada",
    ] as const) {
      expect(STATUS_CONFIG[status].label.length).toBeGreaterThan(0);
      expect(STATUS_CONFIG[status].tone.length).toBeGreaterThan(0);
    }
    expect(STATUS_CONFIG.atrasada.tone).toBe("danger");
    expect(STATUS_CONFIG.entregue.tone).toBe("neutral");
  });
});
