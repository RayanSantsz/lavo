import type { ServiceLine } from "@/shared/domain/servicos";
import type { UUID } from "@/shared/domain/tipos";

export type Role = "owner" | "manager" | "attendant" | "technician";

export interface Tenant {
  id: UUID;
  name: string;
  document: string;
  phone: string;
  email: string;
  plan: PlanCode;
  logoUrl?: string;
  /** Linhas de serviço habilitadas para o tenant. Padrão: apenas estofados. */
  segments?: ServiceLine[];
  onboardingCompleted?: boolean;
  technicalResponsibleName?: string;
  technicalResponsibleDocument?: string;
  artNumber?: string;
  createdAt: string;
}

/**
 * Perfil de acesso do Lavô. Credenciais (senha, sessão) vivem no Supabase Auth;
 * aqui ficam só identidade de negócio, tenant e papel.
 */
export interface User {
  id: UUID;
  tenantId: UUID;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  active: boolean;
  createdAt: string;
}

export type PlanCode = "essencial" | "profissional" | "escala";

export interface Plan {
  code: PlanCode;
  name: string;
  priceCents: number;
  limits: {
    users: number;
    workOrdersPerMonth: number;
    storageGb: number;
    equipment: number;
    contracts: number;
  };
  features: string[];
}

export interface Subscription {
  id: UUID;
  tenantId: UUID;
  plan: PlanCode;
  status: "trial" | "ativa" | "inadimplente" | "cancelada";
  cycleStart: string;
  cycleEnd: string;
  provider: "asaas" | "stripe" | "manual";
  externalId?: string;
  invoices: Array<{
    id: string;
    amountCents: number;
    status: "paga" | "aberta" | "vencida";
    dueDate: string;
  }>;
}
