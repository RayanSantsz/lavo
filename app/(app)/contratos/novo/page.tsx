import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getAllSites, getCustomerOptions, getEquipmentOptions, getStaffOptions } from "@/server/data/queries";
import { ContractForm } from "@/components/feature/contracts/contract-form";

export const metadata: Metadata = { title: "Novo contrato" };

export default async function NewContractPage() {
  const user = await requireUser();
  if (!can(user.role, "contracts:write")) {
    return <p className="text-body text-fg-soft">Seu perfil não pode criar contratos.</p>;
  }
  const [customers, sites, equipmentOptions, staff] = await Promise.all([
    getCustomerOptions(user.tenantId),
    getAllSites(user.tenantId),
    getEquipmentOptions(user.tenantId),
    getStaffOptions(user.tenantId),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start gap-2">
        <Link
          href="/contratos"
          aria-label="Voltar para contratos"
          className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-title font-extrabold text-fg">Novo contrato preventivo</h1>
          <p className="mt-1 text-body text-fg-soft">Defina a frequência, os equipamentos cobertos e as visitas previstas.</p>
        </div>
      </header>
      <ContractForm
        customers={customers.map((customer) => ({ id: customer.id, name: customer.name }))}
        sites={sites}
        equipmentOptions={equipmentOptions.map((item) => ({
          id: item.id,
          customerId: item.customerId,
          siteId: item.siteId,
          label: item.label,
        }))}
        staff={staff.filter((person) => person.role === "technician" || person.role === "manager" || person.role === "owner")}
      />
    </div>
  );
}
