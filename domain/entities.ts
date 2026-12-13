import type { WorkOrderStage, WorkOrderStatus } from "./work-order/status";

export type UUID = string;

export type Role = "owner" | "manager" | "attendant" | "technician";

export type ServiceLine = "estofados" | "climatizacao";

export const SERVICE_CATEGORIES = [
  "lavagem",
  "reforma",
  "impermeabilizacao",
  "outro",
  "diagnostico_ar",
  "higienizacao_ar",
  "manutencao_ar",
  "reparo_ar",
  "recarga_gas",
  "instalacao_ar",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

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

export interface User {
  id: UUID;
  tenantId: UUID;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  passwordHash: string;
  active: boolean;
  /** Incrementado no logout e na troca de senha; invalida tokens antigos. */
  sessionVersion?: number;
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

/** Local de atendimento: permite vários imóveis/locais por cliente. */
export interface Site {
  id: UUID;
  tenantId: UUID;
  customerId: UUID;
  label: string;
  address: Address;
  accessNotes?: string;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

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
  line?: ServiceLine;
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
  line?: ServiceLine;
  category: ServiceCategory;
  equipmentId?: UUID;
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
  line?: ServiceLine;
  siteId?: UUID;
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

export type PhotoKind = "antes" | "depois" | "detalhe";

export interface Photo {
  id: UUID;
  tenantId: UUID;
  workOrderId?: UUID;
  quoteId?: UUID;
  equipmentId?: UUID;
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
  type: "coleta" | "servico" | "entrega" | "manutencao";
  startsAt: string;
  endsAt: string;
  assigneeId?: UUID;
  contractId?: UUID;
  notes?: string;
  createdAt: string;
}

export interface StockItem {
  id: UUID;
  tenantId: UUID;
  name: string;
  category?: "insumo" | "peca" | "gas" | "epi" | "outro";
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
  equipmentId?: UUID;
  createdAt: string;
  createdBy: UUID;
}

export type PlanCode = "essencial" | "profissional" | "escala";

export interface Plan {
  code: PlanCode;
  name: string;
  priceCents: number;
  limits: { users: number; workOrdersPerMonth: number; storageGb: number; equipment: number; contracts: number };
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
  sites: Site[];
  equipment: Equipment[];
  catalog: ServiceCatalogItem[];
  quotes: Quote[];
  workOrders: WorkOrder[];
  maintenanceContracts: MaintenanceContract[];
  maintenanceContractEquipment: MaintenanceContractEquipment[];
  maintenanceVisits: MaintenanceVisit[];
  contractInvoices: ContractInvoice[];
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
  sessionVersion?: number;
}
