import type { UUID } from "@/shared/domain/tipos";

export type PaymentMethod = "pix" | "cartao" | "dinheiro" | "boleto";
export type PaymentStatus = "pendente" | "pago" | "estornado";

export interface Payment {
  id: UUID;
  tenantId: UUID;
  workOrderId: UUID;
  amountCents: number;
  method: PaymentMethod;
  status: PaymentStatus;
  dueDate: string;
  paidAt?: string;
  createdAt: string;
}

export interface Expense {
  id: UUID;
  tenantId: UUID;
  description: string;
  category: string;
  amountCents: number;
  dueDate: string;
  paidAt?: string;
  status: "pago" | "pendente";
}

export interface ContractInvoice {
  id: UUID;
  tenantId: UUID;
  contractId: UUID;
  periodKey: string;
  amountCents: number;
  dueDate: string;
  status: "aberta" | "paga" | "vencida";
  paidAt?: string;
  createdAt: string;
}
