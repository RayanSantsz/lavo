// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canonicalJson, diffCanonical, hashCanonical } from "@/server/db/relational/canonical";

describe("comparador canônico", () => {
  it("ignora ordem de chaves e de coleções, mas não valores", () => {
    const left = {
      customers: [
        { id: "b", name: "B" },
        { id: "a", name: "A" },
      ],
      meta: { version: 2, seededAt: "x" },
    };
    const right = {
      meta: { seededAt: "x", version: 2 },
      customers: [
        { name: "A", id: "a" },
        { name: "B", id: "b" },
      ],
    };
    expect(canonicalJson(left)).toBe(canonicalJson(right));
    expect(hashCanonical(left)).toBe(hashCanonical(right));
    expect(diffCanonical(left, right)).toEqual([]);
  });

  it("ordena itens e histórico, mas preserva a ordem de services e segments", () => {
    const left = {
      quotes: [{ id: "q", items: [{ id: "2" }, { id: "1" }] }],
      workOrders: [
        {
          id: "o",
          items: [
            {
              id: "i",
              services: ["reforma", "lavagem"],
              stageHistory: [
                { at: "2", stage: "secagem" },
                { at: "1", stage: "recebido" },
              ],
            },
          ],
        },
      ],
      tenants: [{ id: "t", segments: ["climatizacao", "estofados"] }],
    };
    const right = {
      quotes: [{ id: "q", items: [{ id: "1" }, { id: "2" }] }],
      workOrders: [
        {
          id: "o",
          items: [
            {
              id: "i",
              services: ["reforma", "lavagem"],
              stageHistory: [
                { at: "1", stage: "recebido" },
                { at: "2", stage: "secagem" },
              ],
            },
          ],
        },
      ],
      tenants: [{ id: "t", segments: ["climatizacao", "estofados"] }],
    };
    expect(diffCanonical(left, right)).toEqual([]);

    const reordered = structuredClone(right);
    reordered.workOrders[0]!.items[0]!.services = ["lavagem", "reforma"];
    expect(diffCanonical(left, reordered).length).toBeGreaterThan(0);
  });

  it("normaliza null/undefined e -0", () => {
    expect(canonicalJson({ a: undefined, b: null, c: -0 })).toBe('{"a":null,"b":null,"c":0}');
  });

  it("reporta caminho e tamanho sem imprimir valores", () => {
    const differences = diffCanonical(
      { customers: [{ id: "a", name: "PII-ORIGEM" }] },
      { customers: [{ id: "a", name: "PII-BANCO" }] },
    );
    expect(differences.length).toBe(1);
    expect(differences[0]).toContain("customers[0].name");
    expect(differences[0]).not.toContain("PII-ORIGEM");
    expect(differences[0]).not.toContain("PII-BANCO");
  });
});
