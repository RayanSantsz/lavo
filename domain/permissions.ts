import type { Role } from "@/domain/entities";

export type Action =
  | "dashboard:view"
  | "customers:read"
  | "customers:write"
  | "customers:delete"
  | "quotes:read"
  | "quotes:write"
  | "quotes:send"
  | "orders:read"
  | "orders:write"
  | "orders:transition"
  | "orders:cancel"
  | "orders:read:own"
  | "equipment:read"
  | "equipment:write"
  | "equipment:delete"
  | "contracts:read"
  | "contracts:write"
  | "maintenance:generate"
  | "schedule:read"
  | "schedule:write"
  | "deliveries:read"
  | "stock:read"
  | "stock:write"
  | "finance:read"
  | "finance:write"
  | "reports:read"
  | "settings:read"
  | "settings:write"
  | "billing:read"
  | "billing:write"
  | "users:write";

const OWNER: Action[] = [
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
  "equipment:read",
  "equipment:write",
  "equipment:delete",
  "contracts:read",
  "contracts:write",
  "maintenance:generate",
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

const MANAGER: Action[] = OWNER.filter((action) => !action.startsWith("billing:write"));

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
  "equipment:read",
  "equipment:write",
  "contracts:read",
  "contracts:write",
  "maintenance:generate",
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
  "equipment:read",
  "contracts:read",
  "schedule:read",
  "deliveries:read",
  "stock:read",
];

const MATRIX: Record<Role, Action[]> = {
  owner: OWNER,
  manager: MANAGER,
  attendant: ATTENDANT,
  technician: TECHNICIAN,
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Proprietário",
  manager: "Gerente",
  attendant: "Atendente",
  technician: "Técnico",
};

export function can(role: Role, action: Action) {
  return MATRIX[role].includes(action);
}

export function assertCan(role: Role, action: Action) {
  if (!can(role, action)) {
    throw new Error("Você não tem permissão para esta ação.");
  }
}

/**
 * Escopo de leitura de OS: `orders:read` enxerga todas; `orders:read:own` só
 * as atribuídas ao próprio usuário. `{}` significa sem filtro de responsável.
 */
export function orderReadScope(role: Role, userId: string): { assigneeId?: string } {
  return can(role, "orders:read") ? {} : { assigneeId: userId };
}

export function visibleNavFor(role: Role) {
  return {
    finance: can(role, "finance:read"),
    stock: can(role, "stock:read"),
    equipment: can(role, "equipment:read"),
    contracts: can(role, "contracts:read"),
    billing: can(role, "billing:read"),
    settings: can(role, "settings:read"),
    reports: can(role, "reports:read"),
  };
}
