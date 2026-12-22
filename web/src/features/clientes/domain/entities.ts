import type { UUID } from "@/shared/domain/tipos";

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
