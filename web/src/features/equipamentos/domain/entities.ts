import type { UUID } from "@/shared/domain/tipos";

export type EquipmentType =
  | "split_hi_wall"
  | "split_piso_teto"
  | "cassete"
  | "janela"
  | "multi_split"
  | "portatil"
  | "outro";

export type EquipmentStatus = "ativo" | "manutencao" | "inativo";

export interface Equipment {
  id: UUID;
  tenantId: UUID;
  customerId: UUID;
  siteId: UUID;
  type: EquipmentType;
  brand: string;
  model: string;
  serial?: string;
  btu: number;
  voltage?: string;
  environment?: string;
  indoorUnit?: string;
  outdoorUnit?: string;
  installedAt?: string;
  warrantyUntil?: string;
  status: EquipmentStatus;
  notes?: string;
  tag?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  createdBy: UUID;
}

export type MaintenanceFrequency = "mensal" | "bimestral" | "trimestral" | "semestral" | "anual";
export type MaintenanceContractStatus = "ativa" | "suspensa" | "encerrada";
export type MaintenanceBillingMode = "mensal" | "por_visita" | "anual";
export type MaintenanceVisitStatus = "prevista" | "agendada" | "concluida" | "atrasada" | "cancelada";

export interface MaintenanceContract {
  id: UUID;
  tenantId: UUID;
  customerId: UUID;
  siteId: UUID;
  /** Código legível do contrato (CT-0001). */
  code: string;
  status: MaintenanceContractStatus;
  frequency: MaintenanceFrequency;
  billingMode: MaintenanceBillingMode;
  startDate: string;
  endDate?: string;
  monthlyValueCents?: number;
  perVisitValueCents?: number;
  nextVisitAt?: string;
  assigneeId?: UUID;
  pmocEnabled: boolean;
  technicalResponsibleName?: string;
  technicalResponsibleDocument?: string;
  artNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  createdBy: UUID;
}

export interface MaintenanceContractEquipment {
  tenantId: UUID;
  contractId: UUID;
  equipmentId: UUID;
  createdAt: string;
}

export interface MaintenanceVisit {
  id: UUID;
  tenantId: UUID;
  contractId: UUID;
  /** Competência da visita (AAAA-MM). */
  periodKey: string;
  dueDate: string;
  status: MaintenanceVisitStatus;
  workOrderId?: UUID;
  appointmentId?: UUID;
  completedAt?: string;
  createdAt: string;
}
