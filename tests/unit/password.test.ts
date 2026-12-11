// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/server/auth/password";

describe("hash de senha com scrypt", () => {
  it("gera o formato scrypt$salt$hash", () => {
    const stored = hashPassword("lavo1234");
    const parts = stored.split("$");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("scrypt");
    expect(parts[1]).toMatch(/^[0-9a-f]{32}$/);
    expect(parts[2]).toMatch(/^[0-9a-f]{128}$/);
  });

  it("usa salt aleatório por hash", () => {
    expect(hashPassword("lavo1234")).not.toBe(hashPassword("lavo1234"));
  });

  it("verifica a senha correta", () => {
    const stored = hashPassword("lavo1234");
    expect(verifyPassword("lavo1234", stored)).toBe(true);
  });

  it("rejeita senha errada", () => {
    const stored = hashPassword("lavo1234");
    expect(verifyPassword("lavo1235", stored)).toBe(false);
    expect(verifyPassword("LAVO1234", stored)).toBe(false);
    expect(verifyPassword("", stored)).toBe(false);
  });

  it("rejeita hash malformado sem quebrar", () => {
    expect(verifyPassword("lavo1234", "")).toBe(false);
    expect(verifyPassword("lavo1234", "plaintext")).toBe(false);
    expect(verifyPassword("lavo1234", "bcrypt$salt$hash")).toBe(false);
    expect(verifyPassword("lavo1234", "scrypt$$hash")).toBe(false);
    expect(verifyPassword("lavo1234", "scrypt$salt$")).toBe(false);
  });

  it("rejeita hash com tamanho diferente (evita timingSafeEqual lançar)", () => {
    const stored = hashPassword("lavo1234");
    const [, salt] = stored.split("$");
    const truncated = `scrypt$${salt}$abcd`;
    expect(verifyPassword("lavo1234", truncated)).toBe(false);
  });

  it("normaliza diferenças de acento? não: senha é byte a byte", () => {
    const stored = hashPassword("senha-com-ação");
    expect(verifyPassword("senha-com-ação", stored)).toBe(true);
    expect(verifyPassword("senha-com-acao", stored)).toBe(false);
  });
});
