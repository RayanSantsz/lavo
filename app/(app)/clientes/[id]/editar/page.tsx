import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { can, orderReadScope } from "@/domain/permissions";
import { getCustomerDetail } from "@/server/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/link-button";
import { CustomerForm } from "@/components/feature/customers/customer-form";

export const metadata: Metadata = { title: "Editar cliente" };

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getCustomerDetail(user.tenantId, id, orderReadScope(user.role, user.id));

  if (!detail) notFound();

  if (!can(user.role, "customers:write")) {
    return (
      <EmptyState
        title="Sem permissão para editar"
        description="Seu perfil pode consultar a ficha, mas não alterar os dados do cliente."
        action={<LinkButton href={`/clientes/${id}`} variant="secondary">Voltar para a ficha</LinkButton>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[
          { label: "Clientes", href: "/clientes" },
          { label: detail.customer.name, href: `/clientes/${id}` },
          { label: "Editar" },
        ]}
        title={`Editar ${detail.customer.name}`}
        description="Alterações em telefone, endereço e consentimento ficam registradas no histórico."
      />
      <CustomerForm customer={detail.customer} />
    </div>
  );
}
