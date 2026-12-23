import { describe, expect, it } from "vitest";
import {
  AC_SERVICE_CATEGORIES,
  SERVICE_CATEGORIES,
  SERVICE_LINE_LABEL,
  categoryLabel,
  isClimatizacaoCategory,
  lineForServices,
  serviceLineForCategory,
} from "./servicos";

describe("serviços e linhas", () => {
  it("infere a linha pelas categorias e respeita a linha explícita", () => {
    expect(lineForServices(["lavagem"])).toBe("estofados");
    expect(lineForServices(["higienizacao_ar"])).toBe("climatizacao");
    expect(lineForServices(["lavagem", "recarga_gas"])).toBe("climatizacao");
    expect(lineForServices(["outro"], "climatizacao")).toBe("climatizacao");
    expect(lineForServices(["higienizacao_ar"], "estofados")).toBe("estofados");
  });

  it("classifica as categorias de climatização", () => {
    expect(SERVICE_CATEGORIES.every((category) => typeof category === "string")).toBe(true);
    expect(AC_SERVICE_CATEGORIES.every(isClimatizacaoCategory)).toBe(true);
    expect(isClimatizacaoCategory("lavagem")).toBe(false);
    expect(serviceLineForCategory("diagnostico_ar")).toBe("climatizacao");
    expect(serviceLineForCategory("lavagem")).toBe("estofados");
  });

  it("tem rótulos em pt-BR para linhas e categorias", () => {
    expect(SERVICE_LINE_LABEL).toEqual({
      estofados: "Estofados",
      climatizacao: "Ar-condicionado",
    });
    expect(categoryLabel("higienizacao_ar")).toBe("Higienização (ar)");
    expect(categoryLabel("impermeabilizacao")).toBe("Impermeabilização");
  });
});
