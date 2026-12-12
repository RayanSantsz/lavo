import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getAllSites, getCustomerOptions, getEquipmentDetail } from "@/server/data/queries";
import { EquipmentForm } from "@/components/feature/equipment/equipment-form";

export const metadata: Metadata = { title: "Editar equipamento" };

export default async function EditEquipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!can(user.role, "equipment:write")) {
    return <p className="text-body text-fg-soft">Seu perfil não pode editar equipamentos.</p>;
  }
  const { id } = await params;
  const [detail, customers, sites] = await Promise.all([
    getEquipmentDetail(user.tenantId, id),
    getCustomerOptions(user.tenantId),
    getAllSites(user.tenantId),
  ]);
  if (!detail) notFound();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start gap-2">
        <Link
          href={`/equipamentos/${id}`}
          aria-label="Voltar para o equipamento"
          className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-title font-extrabold text-fg">Editar equipamento</h1>
          <p className="mt-1 text-body text-fg-soft">{detail.equipment.brand} {detail.equipment.model}</p>
        </div>
      </header>
      <EquipmentForm
        customers={customers.map((customer) => ({ id: customer.id, name: customer.name }))}
        sites={sites}
        equipment={detail.equipment}
      />
    </div>
  );
}
