import type { Address } from "@/features/clientes/domain/entities";
import type { QuoteTravel } from "@/features/orcamentos/domain/entities";
import type { ServiceCategory, ServiceLine } from "@/shared/domain/servicos";
import type { UUID } from "@/shared/domain/tipos";
import type { WorkOrderStage, WorkOrderStatus } from "./status";

export interface ChecklistEntry {
  key: string;
  label: string;
  done: boolean;
  note?: string;
  value?: string;
}

export interface WorkOrderItem {
  id: UUID;
  piece: string;
  line?: ServiceLine;
  services: ServiceCategory[];
  equipmentId?: UUID;
  checklist?: ChecklistEntry[];
  measurements?: Record<string, string>;
  stage: WorkOrderStage;
  priceCents: number;
  assigneeId?: UUID;
  stageHistory: Array<{ stage: WorkOrderStage; at: string; by: UUID }>;
}

export interface WorkOrder {
  id: UUID;
  tenantId: UUID;
  number: number;
  customerId: UUID;
  quoteId?: UUID;
  line?: ServiceLine;
  siteId?: UUID;
  contractId?: UUID;
  status: WorkOrderStatus;
  items: WorkOrderItem[];
  deadline: string;
  scheduledAt?: string;
  addressId?: UUID;
  address?: Address;
  totalCents: number;
  /** Deslocamento copiado do orçamento de origem (não compõe os itens). */
  travel?: QuoteTravel;
  notes?: string;
  internalNotes?: string;
  assigneeId?: UUID;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
  canceledAt?: string;
  cancelReason?: string;
  createdBy: UUID;
}
