import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/link-button";
import { CustomerForm } from "@/components/feature/customers/customer-form";

export const metadata: Metadata = { title: "Novo cliente" };

export default async function NewCustomerPage() {
  const user = await requireUser();

  if (!can(user.role, "customers:write")) {
    return (
      <EmptyState
        title="Sem permissão para cadastrar"
        description="Seu perfil não pode criar clientes. Peça a um proprietário ou gerente para ajustar seu acesso."
        action={<LinkButton href="/clientes" variant="secondary">Voltar para clientes</LinkButton>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Clientes", href: "/clientes" }, { label: "Novo cliente" }]}
        title="Novo cliente"
        description="Quanto mais completo o cadastro, menos ida e volta na hora de agendar a coleta."
      />
      <CustomerForm />
    </div>
  );
}
