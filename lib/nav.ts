import type { Role } from "@/domain/entities";
import type { ServiceLine } from "@/domain/entities";
import { visibleNavFor } from "@/domain/permissions";
import { messages, navItems, type NavKey } from "@/messages/pt-BR";

export interface NavGroup {
  label: string;
  items: NavKey[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: messages.nav.operation,
    items: ["home", "customers", "quotes", "orders", "schedule", "equipment", "deliveries"],
  },
  { label: messages.nav.management, items: ["contracts", "stock", "finance", "reports"] },
  { label: messages.nav.account, items: ["settings", "billing"] },
];

export function navGroupsForRole(role: Role, segments?: ServiceLine[]): NavGroup[] {
  const visible = visibleNavFor(role);
  const climatizacao = segments?.includes("climatizacao") ?? true;
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((key) => {
      if (key === "stock") return visible.stock;
      if (key === "finance") return visible.finance;
      if (key === "reports") return visible.reports;
      if (key === "settings") return visible.settings;
      if (key === "billing") return visible.billing;
      if (key === "equipment") return visible.equipment && climatizacao;
      if (key === "contracts") return visible.contracts && climatizacao;
      return true;
    }),
  })).filter((group) => group.items.length > 0);
}

export function navItem(key: NavKey) {
  return navItems[key];
}

export function isNavActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const MOBILE_NAV: NavKey[] = ["home", "orders", "schedule", "customers"];
