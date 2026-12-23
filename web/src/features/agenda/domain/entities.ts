import type { UUID } from "@/shared/domain/tipos";

export interface Appointment {
  id: UUID;
  tenantId: UUID;
  workOrderId: UUID;
  type: "coleta" | "servico" | "entrega" | "manutencao";
  startsAt: string;
  endsAt: string;
  assigneeId?: UUID;
  contractId?: UUID;
  notes?: string;
  createdAt: string;
}
