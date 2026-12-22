import { describe, expect, it } from "vitest";
import { credenciaisSchema, destinoSeguro, normalizarEmail } from "./credenciais";

describe("credenciais de acesso", () => {
  it("aceita e-mail válido com senha de 6+ caracteres", () => {
    const resultado = credenciaisSchema.safeParse({
      email: "  Pessoa@Empresa.com.br ",
      senha: "segredo123",
    });
    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.email).toBe("pessoa@empresa.com.br");
  });

  it("recusa e-mail inválido e senha curta", () => {
    const resultado = credenciaisSchema.safeParse({ email: "sem-arroba", senha: "123" });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      const campos = resultado.error.flatten().fieldErrors;
      expect(campos.email?.[0]).toBe("Informe um e-mail válido.");
      expect(campos.senha?.[0]).toBe("A senha deve ter pelo menos 6 caracteres.");
    }
  });

  it("normaliza o e-mail", () => {
    expect(normalizarEmail("  MARCOS@Lavo.com.br ")).toBe("marcos@lavo.com.br");
  });

  it("bloqueia destino externo e aceita caminho interno", () => {
    expect(destinoSeguro("/clientes?q=ana")).toBe("/clientes?q=ana");
    expect(destinoSeguro("https://exemplo.com")).toBe("/");
    expect(destinoSeguro("//exemplo.com")).toBe("/");
    expect(destinoSeguro("/ok\\fora")).toBe("/");
    expect(destinoSeguro(null)).toBe("/");
  });
});
