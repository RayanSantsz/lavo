import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getAllSites, getCustomerOptions } from "@/server/data/queries";
import { EquipmentForm } from "@/components/feature/equipment/equipment-form";

export const metadata: Metadata = { title: "Novo equipamento" };

export default async function NewEquipmentPage() {
  const user = await requireUser();
  if (!can(user.role, "equipment:write")) {
    return <p className="text-body text-fg-soft">Seu perfil não pode cadastrar equipamentos.</p>;
  }
  const [customers, sites] = await Promise.all([getCustomerOptions(user.tenantId), getAllSites(user.tenantId)]);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start gap-2">
        <Link
          href="/equipamentos"
          aria-label="Voltar para equipamentos"
          className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-title font-extrabold text-fg">Novo equipamento</h1>
          <p className="mt-1 text-body text-fg-soft">Cadastre a unidade para vincular orçamentos, OS e preventivas.</p>
        </div>
      </header>

      {customers.length === 0 ? (
        <p className="card-surface p-5 text-body text-fg-soft">
          Cadastre um cliente antes de adicionar equipamentos.
        </p>
      ) : (
        <EquipmentForm customers={customers.map((customer) => ({ id: customer.id, name: customer.name }))} sites={sites} />
      )}
    </div>
  );
}
