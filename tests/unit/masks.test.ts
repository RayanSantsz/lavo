// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  formatCep,
  formatCurrencyInput,
  formatDocument,
  formatPhoneBR,
  formatQuantidade,
  onlyDigits,
  parseCurrencyToCents,
} from "@/lib/masks";

describe("onlyDigits", () => {
  it("remove tudo que não é dígito", () => {
    expect(onlyDigits("(11) 98812-0044")).toBe("11988120044");
    expect(onlyDigits("R$ 1.234,56")).toBe("123456");
    expect(onlyDigits("abc")).toBe("");
  });
});

describe("formatPhoneBR", () => {
  it("formata celular completo", () => {
    expect(formatPhoneBR("11988120044")).toBe("(11) 98812-0044");
    expect(formatPhoneBR("(11) 98812-0044")).toBe("(11) 98812-0044");
  });

  it("formata parcialmente enquanto o usuário digita", () => {
    expect(formatPhoneBR("")).toBe("");
    expect(formatPhoneBR("1")).toBe("(1");
    expect(formatPhoneBR("11")).toBe("(11");
    expect(formatPhoneBR("1198")).toBe("(11) 98");
    expect(formatPhoneBR("113881")).toBe("(11) 3881");
    expect(formatPhoneBR("1138812000")).toBe("(11) 3881-2000");
  });

  it("remove DDI 55 quando o número tem 10 ou 11 dígitos após o DDI", () => {
    expect(formatPhoneBR("5511988120044")).toBe("(11) 98812-0044");
    expect(formatPhoneBR("+55 11 98812-0044")).toBe("(11) 98812-0044");
  });

  it("trunca em 11 dígitos", () => {
    expect(formatPhoneBR("119881200441234")).toBe("(11) 98812-0044");
  });
});

describe("formatCep", () => {
  it("aplica máscara 00000-000", () => {
    expect(formatCep("01310100")).toBe("01310-100");
    expect(formatCep("01310-100")).toBe("01310-100");
  });

  it("mantém parcial sem hífen", () => {
    expect(formatCep("")).toBe("");
    expect(formatCep("01310")).toBe("01310");
  });

  it("trunca em 8 dígitos", () => {
    expect(formatCep("0131010099")).toBe("01310-100");
  });
});

describe("formatDocument", () => {
  it("aplica máscara de CPF", () => {
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatDocument("529.982.247-25")).toBe("529.982.247-25");
  });

  it("mantém CPF parcial legível", () => {
    expect(formatDocument("52998")).toBe("529.98");
  });

  it("aplica máscara de CNPJ", () => {
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatDocument("11.222.333/0001-81")).toBe("11.222.333/0001-81");
    // entrada parcial (≤ 11 dígitos) usa a máscara de CPF; vira CNPJ a partir do 12º dígito
    expect(formatDocument("11222333")).toBe("112.223.33");
    expect(formatDocument("112223330001")).toBe("11.222.333/0001");
  });

  it("trunca em 14 dígitos", () => {
    expect(formatDocument("112223330001819999")).toBe("11.222.333/0001-81");
  });
});

describe("parseCurrencyToCents", () => {
  it("converte número decimal em centavos", () => {
    expect(parseCurrencyToCents(12.34)).toBe(1234);
    expect(parseCurrencyToCents(0)).toBe(0);
  });

  it("interpreta texto mascarado como centavos", () => {
    expect(parseCurrencyToCents("1.234,56")).toBe(123456);
    expect(parseCurrencyToCents("R$ 180,00")).toBe(18000);
    expect(parseCurrencyToCents("0,05")).toBe(5);
    expect(parseCurrencyToCents("5")).toBe(5);
  });

  it("trata vazio, lixo e negativo", () => {
    expect(parseCurrencyToCents("")).toBe(0);
    expect(parseCurrencyToCents("   ")).toBe(0);
    expect(parseCurrencyToCents("abc")).toBe(0);
    expect(parseCurrencyToCents("-10,00")).toBe(-1000);
    expect(parseCurrencyToCents("-")).toBe(0);
  });
});

describe("formatCurrencyInput", () => {
  it("mostra valor editável em reais", () => {
    expect(formatCurrencyInput(0)).toBe("0,00");
    expect(formatCurrencyInput(100)).toBe("1,00");
    expect(formatCurrencyInput(123456)).toBe("1.234,56");
    expect(formatCurrencyInput(123456789)).toBe("1.234.567,89");
  });

  it("preserva o sinal negativo", () => {
    expect(formatCurrencyInput(-123456)).toBe("-1.234,56");
  });
});

describe("formatQuantidade", () => {
  it("usa vírgula decimal e até 3 casas", () => {
    expect(formatQuantidade(1.5)).toBe("1,5");
    expect(formatQuantidade(22)).toBe("22");
    expect(formatQuantidade(1.23456)).toBe("1,235");
    expect(formatQuantidade(1234.5)).toBe("1.234,5");
  });
});
