// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checklistForServices, checklistProgress, isChecklistComplete } from "@/domain/checklists";

describe("checklists de climatização", () => {
  it("higienização gera o checklist de limpeza", () => {
    const checklist = checklistForServices(["higienizacao_ar"]);
    expect(checklist.length).toBeGreaterThan(5);
    expect(checklist.map((entry) => entry.key)).toContain("evaporador");
    expect(checklist.map((entry) => entry.key)).toContain("bandeja-dreno");
    expect(checklist.every((entry) => entry.done === false)).toBe(true);
  });

  it("preventiva inclui medições e teste final", () => {
    const keys = checklistForServices(["manutencao_ar"]).map((entry) => entry.key);
    expect(keys).toContain("pressoes");
    expect(keys).toContain("delta-t");
    expect(keys).toContain("teste-final");
  });

  it("combina serviços sem repetir itens", () => {
    const checklist = checklistForServices(["higienizacao_ar", "manutencao_ar"]);
    const keys = checklist.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("evaporador");
    expect(keys).toContain("pressoes");
  });

  it("calcula progresso e conclusão", () => {
    const checklist = checklistForServices(["higienizacao_ar"]);
    expect(checklistProgress(checklist)).toBe(0);
    expect(isChecklistComplete(checklist)).toBe(false);
    const done = checklist.map((entry) => ({ ...entry, done: true }));
    expect(checklistProgress(done)).toBe(100);
    expect(isChecklistComplete(done)).toBe(true);
    expect(isChecklistComplete(undefined)).toBe(true);
  });

  it("serviço de estofados não gera checklist técnico", () => {
    expect(checklistForServices(["lavagem", "reforma"])).toEqual([]);
  });
});
