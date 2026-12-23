import { describe, expect, it } from "vitest";
import {
  AC_CATALOG_TEMPLATE,
  ESTOFADO_CATALOG_TEMPLATE,
  catalogTemplateFor,
} from "./catalog-templates";

describe("modelos de catálogo por segmento", () => {
  it("seleciona só os itens dos segmentos habilitados", () => {
    expect(catalogTemplateFor(["estofados"])).toEqual(ESTOFADO_CATALOG_TEMPLATE);
    expect(catalogTemplateFor(["climatizacao"])).toEqual(AC_CATALOG_TEMPLATE);
    expect(catalogTemplateFor(["estofados", "climatizacao"])).toHaveLength(
      ESTOFADO_CATALOG_TEMPLATE.length + AC_CATALOG_TEMPLATE.length,
    );
    expect(catalogTemplateFor([])).toEqual([]);
  });

  it("todo item tem preço, duração e unidade válidos", () => {
    for (const item of [...ESTOFADO_CATALOG_TEMPLATE, ...AC_CATALOG_TEMPLATE]) {
      expect(item.name.length).toBeGreaterThan(2);
      expect(item.basePriceCents).toBeGreaterThan(0);
      expect(item.estimatedMinutes).toBeGreaterThan(0);
      expect(item.unit.length).toBeGreaterThan(0);
    }
  });
});
