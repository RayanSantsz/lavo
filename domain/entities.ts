import type { WorkOrderStage, WorkOrderStatus } from "./work-order/status";

export type UUID = string;

export type Role = "owner" | "manager" | "attendant" | "technician";

export type ServiceCategory = "lavagem" | "reforma" | "impermeabilizacao" | "outro";

export interface Tenant {
  id: UUID;
  name: string;
  document: string;
  phone: string;
  email: string;
  plan: PlanCode;
  logoUrl?: string;
  createdAt: string;
}

export interface User {
  id: UUID;
  tenantId: UUID;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export interface Address {
  cep: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
  latitude?: number;
  longitude?: number;
}

export interface Customer {
  id: UUID;
  tenantId: UUID;
  type: "PF" | "PJ";
  name: string;
  document?: string;
  phone: string;
  email?: string;
  address?: Address;
  consent: {
    granted: boolean;
    at?: string;
    source?: string;
  };
  origin?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  createdBy: UUID;
}

export interface ServiceCatalogItem {
  id: UUID;
  tenantId: UUID;
  name: string;
  category: ServiceCategory;
  basePriceCents: number;
  unit: string;
  estimatedMinutes: number;
  active: boolean;
  createdAt: string;
}

export type QuoteStatus = "rascunho" | "enviado" | "aprovado" | "recusado" | "expirado";

export interface QuoteItem {
  id: UUID;
  description: string;
  serviceId?: UUID;
  category: ServiceCategory;
  quantity: number;
  unitPriceCents: number;
}

export interface QuoteTravel {
  originLabel: string;
  destinationLabel: string;
  distanceKm: number; // ida
  billableKm: number; // ida e volta, quando roundTrip
  rateCentsPerKm: number;
  totalCents: number;
  roundTrip: boolean;
}

export interface Quote {
  id: UUID;
  tenantId: UUID;
  number: number;
  customerId: UUID;
  status: QuoteStatus;
  items: QuoteItem[];
  discountCents: number;
  totalCents: number;
  validUntil: string;
  notes?: string;
  travel?: QuoteTravel;
  publicToken: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
  approvedAt?: string;
  createdBy: UUID;
}

export interface WorkOrderItem {
  id: UUID;
  piece: string;
  services: ServiceCategory[];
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

export type PhotoKind = "antes" | "depois" | "detalhe";

export interface Photo {
  id: UUID;
  tenantId: UUID;
  workOrderId?: UUID;
  quoteId?: UUID;
  kind: PhotoKind;
  key: string;
  contentType: string;
  size: number;
  createdAt: string;
  createdBy: UUID;
}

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

export interface Appointment {
  id: UUID;
  tenantId: UUID;
  workOrderId: UUID;
  type: "coleta" | "servico" | "entrega";
  startsAt: string;
  endsAt: string;
  assigneeId?: UUID;
  notes?: string;
  createdAt: string;
}

export interface StockItem {
  id: UUID;
  tenantId: UUID;
  name: string;
  unit: string;
  balance: number;
  minimum: number;
  costCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: UUID;
  tenantId: UUID;
  stockItemId: UUID;
  type: "entrada" | "saida" | "ajuste";
  quantity: number;
  reason?: string;
  workOrderId?: UUID;
  createdAt: string;
  createdBy: UUID;
}

export type PlanCode = "essencial" | "profissional" | "escala";

export interface Plan {
  code: PlanCode;
  name: string;
  priceCents: number;
  limits: { users: number; workOrdersPerMonth: number; storageGb: number };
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
  invoices: Array<{ id: string; amountCents: number; status: "paga" | "aberta" | "vencida"; dueDate: string }>;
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

export interface AuditLog {
  id: UUID;
  tenantId: UUID;
  actorId: UUID;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  createdAt: string;
}

export interface DatabaseShape {
  version: number;
  seededAt: string;
  tenants: Tenant[];
  users: User[];
  customers: Customer[];
  catalog: ServiceCatalogItem[];
  quotes: Quote[];
  workOrders: WorkOrder[];
  photos: Photo[];
  payments: Payment[];
  appointments: Appointment[];
  stockItems: StockItem[];
  stockMovements: StockMovement[];
  expenses: Expense[];
  subscriptions: Subscription[];
  auditLogs: AuditLog[];
}

export interface SessionUser {
  id: UUID;
  tenantId: UUID;
  name: string;
  email: string;
  role: Role;
}
