// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ROLE_LABEL,
  assertCan,
  can,
  visibleNavFor,
  type Action,
} from "@/domain/permissions";
import type { Role } from "@/domain/entities";

const ALL_ACTIONS: Action[] = [
  "dashboard:view",
  "customers:read",
  "customers:write",
  "customers:delete",
  "quotes:read",
  "quotes:write",
  "quotes:send",
  "orders:read",
  "orders:write",
  "orders:transition",
  "orders:cancel",
  "orders:read:own",
  "schedule:read",
  "schedule:write",
  "deliveries:read",
  "stock:read",
  "stock:write",
  "finance:read",
  "finance:write",
  "reports:read",
  "settings:read",
  "settings:write",
  "billing:read",
  "billing:write",
  "users:write",
];

// `orders:read:own` é um recorte específico do técnico, não um superpoder do owner.
const OWNER: Action[] = ALL_ACTIONS.filter((action) => action !== "orders:read:own");
const MANAGER: Action[] = OWNER.filter((action) => action !== "billing:write");
const ATTENDANT: Action[] = [
  "dashboard:view",
  "customers:read",
  "customers:write",
  "quotes:read",
  "quotes:write",
  "quotes:send",
  "orders:read",
  "orders:write",
  "orders:transition",
  "schedule:read",
  "schedule:write",
  "deliveries:read",
  "stock:read",
  "finance:read",
];
const TECHNICIAN: Action[] = [
  "dashboard:view",
  "customers:read",
  "quotes:read",
  "orders:read:own",
  "orders:transition",
  "schedule:read",
  "deliveries:read",
  "stock:read",
];

const EXPECTED: Record<Role, Action[]> = {
  owner: OWNER,
  manager: MANAGER,
  attendant: ATTENDANT,
  technician: TECHNICIAN,
};

describe("matriz de permissões por papel", () => {
  it("owner tem todas as ações de gestão", () => {
    for (const action of OWNER) {
      expect(can("owner", action), `owner/${action}`).toBe(true);
    }
    // `orders:read:own` é o recorte do técnico; owner enxerga todas as OS via orders:read
    expect(can("owner", "orders:read")).toBe(true);
    expect(can("owner", "orders:read:own")).toBe(false);
  });

  it("manager perde apenas billing:write", () => {
    expect(can("manager", "billing:write")).toBe(false);
    expect(can("manager", "billing:read")).toBe(true);
    expect(can("manager", "users:write")).toBe(true);
    expect(can("manager", "settings:write")).toBe(true);
  });

  it("atendente opera o dia a dia mas não cancela nem mexe em dinheiro", () => {
    expect(can("attendant", "customers:write")).toBe(true);
    expect(can("attendant", "quotes:send")).toBe(true);
    expect(can("attendant", "orders:transition")).toBe(true);
    expect(can("attendant", "orders:cancel")).toBe(false);
    expect(can("attendant", "finance:read")).toBe(true);
    expect(can("attendant", "finance:write")).toBe(false);
    expect(can("attendant", "customers:delete")).toBe(false);
    expect(can("attendant", "settings:write")).toBe(false);
  });

  it("técnico lê o próprio trabalho e nunca cancela nem vê financeiro", () => {
    expect(can("technician", "orders:transition")).toBe(true);
    expect(can("technician", "orders:read:own")).toBe(true);
    expect(can("technician", "orders:read")).toBe(false);
    expect(can("technician", "orders:cancel")).toBe(false);
    expect(can("technician", "finance:read")).toBe(false);
    expect(can("technician", "finance:write")).toBe(false);
    expect(can("technician", "quotes:write")).toBe(false);
    expect(can("technician", "customers:write")).toBe(false);
    expect(can("technician", "settings:read")).toBe(false);
  });

  it("matriz inteira bate com o esperado, ação por ação", () => {
    const roles: Role[] = ["owner", "manager", "attendant", "technician"];
    for (const role of roles) {
      for (const action of ALL_ACTIONS) {
        const expected = EXPECTED[role].includes(action);
        expect(can(role, action), `${role} x ${action}`).toBe(expected);
      }
    }
  });
});

describe("assertCan", () => {
  it("não lança quando a ação é permitida", () => {
    expect(() => assertCan("owner", "orders:cancel")).not.toThrow();
    expect(() => assertCan("technician", "orders:transition")).not.toThrow();
  });

  it("lança mensagem em pt-BR quando a ação é negada", () => {
    expect(() => assertCan("technician", "orders:cancel")).toThrow(
      "Você não tem permissão para esta ação.",
    );
    expect(() => assertCan("attendant", "finance:write")).toThrow();
    expect(() => assertCan("manager", "billing:write")).toThrow();
  });
});

describe("visibleNavFor", () => {
  it("owner vê todas as áreas de gestão", () => {
    expect(visibleNavFor("owner")).toEqual({
      finance: true,
      stock: true,
      equipment: true,
      contracts: true,
      billing: true,
      settings: true,
      reports: true,
    });
  });

  it("gerente vê gestão e cobrança em leitura, sem escrever cobrança", () => {
    expect(visibleNavFor("manager")).toEqual({
      finance: true,
      stock: true,
      equipment: true,
      contracts: true,
      billing: true,
      settings: true,
      reports: true,
    });
    expect(can("manager", "billing:write")).toBe(false);
  });

  it("atendente vê financeiro e estoque, mas não relatórios, configurações nem cobrança", () => {
    expect(visibleNavFor("attendant")).toEqual({
      finance: true,
      stock: true,
      equipment: true,
      contracts: true,
      billing: false,
      settings: false,
      reports: false,
    });
  });

  it("técnico só vê o essencial", () => {
    expect(visibleNavFor("technician")).toEqual({
      finance: false,
      stock: true,
      equipment: true,
      contracts: true,
      billing: false,
      settings: false,
      reports: false,
    });
  });
});

describe("rótulos de papel", () => {
  it("estão em pt-BR", () => {
    expect(ROLE_LABEL).toEqual({
      owner: "Proprietário",
      manager: "Gerente",
      attendant: "Atendente",
      technician: "Técnico",
    });
  });
});
