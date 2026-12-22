import type { ServiceCategory, ServiceLine } from "@/shared/domain/servicos";
import type { UUID } from "@/shared/domain/tipos";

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
