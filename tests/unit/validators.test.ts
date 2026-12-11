// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  cepErrorMessage,
  documentErrorMessage,
  isValidCep,
  isValidCnpj,
  isValidCpf,
  isValidDocument,
  isValidEmail,
  isValidPhoneBR,
  normalizePhoneE164,
  phoneErrorMessage,
} from "@/lib/validators";

describe("CEP", () => {
  it("aceita 8 dígitos com ou sem máscara", () => {
    expect(isValidCep("01310100")).toBe(true);
    expect(isValidCep("01310-100")).toBe(true);
    expect(isValidCep("  01310-100  ")).toBe(true);
  });

  it("rejeita quantidade diferente de 8 dígitos", () => {
    expect(isValidCep("0131010")).toBe(false);
    expect(isValidCep("013101000")).toBe(false);
    expect(isValidCep("")).toBe(false);
    expect(isValidCep("abcdefgh")).toBe(false);
  });
});

describe("telefone brasileiro (DDD + 9)", () => {
  it("aceita celular com 11 dígitos em qualquer máscara", () => {
    expect(isValidPhoneBR("11988120044")).toBe(true);
    expect(isValidPhoneBR("(11) 98812-0044")).toBe(true);
    expect(isValidPhoneBR("+55 11 99812-0044")).toBe(true);
    expect(isValidPhoneBR("+5511988120044")).toBe(true);
  });

  it("remove o prefixo 55 apenas quando há 13 dígitos", () => {
    expect(isValidPhoneBR("5511988120044")).toBe(true);
    // 11 dígitos com DDD 55 é número local, não deve sofrer strip
    expect(isValidPhoneBR("55988120044")).toBe(true);
  });

  it("rejeita fixo, DDD inválido e nono dígito ausente", () => {
    expect(isValidPhoneBR("1138812000")).toBe(false); // 10 dígitos
    expect(isValidPhoneBR("(11) 3881-2000")).toBe(false);
    expect(isValidPhoneBR("00988120044")).toBe(false); // DDD 00
    expect(isValidPhoneBR("11888120044")).toBe(false); // não começa em 9
    expect(isValidPhoneBR("")).toBe(false);
  });

  it("normaliza para E.164", () => {
    expect(normalizePhoneE164("(11) 98812-0044")).toBe("+5511988120044");
    expect(normalizePhoneE164("11988120044")).toBe("+5511988120044");
    expect(normalizePhoneE164("+55 11 98812-0044")).toBe("+5511988120044");
    expect(normalizePhoneE164("5511988120044")).toBe("+5511988120044");
    expect(normalizePhoneE164("1138812000")).toBe("+551138812000");
  });
});

describe("CPF", () => {
  it("aceita CPFs válidos", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("390.533.447-05")).toBe(true);
    expect(isValidCpf("111.444.777-35")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
  });

  it("rejeita dígito verificador errado, repetidos e tamanho inválido", () => {
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("5299822472")).toBe(false);
    expect(isValidCpf("529982247250")).toBe(false);
    expect(isValidCpf("")).toBe(false);
  });
});

describe("CNPJ", () => {
  it("aceita CNPJs válidos", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11222333000181")).toBe(true);
    expect(isValidCnpj("04.252.011/0001-10")).toBe(true);
    expect(isValidCnpj("34.028.316/0001-03")).toBe(true);
  });

  it("rejeita dígito verificador errado, repetidos e tamanho inválido", () => {
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCnpj("00.000.000/0000-00")).toBe(false);
    expect(isValidCnpj("1122233300018")).toBe(false);
    expect(isValidCnpj("")).toBe(false);
  });
});

describe("documento genérico", () => {
  it("decide pelo tamanho entre CPF e CNPJ", () => {
    expect(isValidDocument("529.982.247-25")).toBe(true);
    expect(isValidDocument("11.222.333/0001-81")).toBe(true);
    expect(isValidDocument("529.982.247-24")).toBe(false);
    expect(isValidDocument("11.222.333/0001-82")).toBe(false);
  });

  it("rejeita tamanhos que não são 11 nem 14 dígitos", () => {
    expect(isValidDocument("123")).toBe(false);
    expect(isValidDocument("1234567890")).toBe(false);
    expect(isValidDocument("123456789012345")).toBe(false);
  });
});

describe("e-mail", () => {
  it("aceita endereços plausíveis", () => {
    expect(isValidEmail("ana.martins@email.com")).toBe(true);
    expect(isValidEmail("contato@buffetjardim.com.br")).toBe(true);
    expect(isValidEmail("  oi@studioaurora.com  ")).toBe(true);
  });

  it("rejeita endereços inválidos", () => {
    expect(isValidEmail("sem-arroba")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("a@b.c")).toBe(false);
    expect(isValidEmail("a b@c.com")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});

describe("mensagens de erro", () => {
  it("são textos em pt-BR não vazios", () => {
    expect(phoneErrorMessage).toBe("Informe o DDD e 9 dígitos.");
    expect(documentErrorMessage).toBe("Informe um CPF ou CNPJ válido.");
    expect(cepErrorMessage).toBe("Informe um CEP com 8 dígitos.");
  });
});
