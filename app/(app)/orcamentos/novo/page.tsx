import type { Metadata } from "next";
import Link from "next/link";
import { Lock, UserPlus, Users } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getCatalog, getCustomerOptions, getTenant } from "@/server/data/queries";
import { can, ROLE_LABEL } from "@/domain/permissions";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/states";
import { QuoteEditor } from "@/components/feature/quotes/quote-editor";
import type { ServiceLine } from "@/domain/entities";

export const metadata: Metadata = { title: "Novo orçamento" };

function QuotePageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="flex flex-col gap-2">
      <nav aria-label="Trilha de navegação" className="flex flex-wrap items-center gap-2 text-caption text-fg-soft">
        <Link href="/orcamentos" className="rounded-xs transition-fast hover:text-accent">
          Orçamentos
        </Link>
        <span aria-hidden="true" className="text-border-strong">
          /
        </span>
        <span aria-current="page" className="font-semibold text-fg">
          Criar
        </span>
      </nav>
      <div>
        <h1 className="text-display text-fg">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-body text-fg-soft">{description}</p> : null}
      </div>
    </header>
  );
}

export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<{ linha?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const canWrite = can(user.role, "quotes:write");

  if (!canWrite) {
    return (
      <div className="flex flex-col gap-6">
        <QuotePageHeader title="Novo orçamento" description="Criar e enviar propostas para clientes." />
        <EmptyState
          icon={Lock}
          title="Seu perfil não cria orçamentos"
          description={`O perfil ${ROLE_LABEL[user.role]} tem acesso de leitura aos orçamentos. Peça a um proprietário, gerente ou atendente para montar a proposta.`}
          action={
            <LinkButton href="/orcamentos" variant="secondary">
              Voltar para orçamentos
            </LinkButton>
          }
        />
      </div>
    );
  }

  const [customers, catalog, tenant] = await Promise.all([
    getCustomerOptions(user.tenantId),
    getCatalog(user.tenantId),
    getTenant(user.tenantId),
  ]);
  const enabledLines: ServiceLine[] =
    tenant?.segments && tenant.segments.length > 0 ? tenant.segments : ["estofados"];
  const defaultLine: ServiceLine = params.linha === "climatizacao" && enabledLines.includes("climatizacao") ? "climatizacao" : "estofados";

  if (customers.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <QuotePageHeader
          title="Novo orçamento"
          description="Todo orçamento é vinculado a um cliente cadastrado."
        />
        <EmptyState
          icon={Users}
          title="Nenhum cliente cadastrado"
          description="Cadastre o cliente primeiro — nome e WhatsApp bastam. Depois é só voltar e montar a proposta."
          action={
            <LinkButton href="/clientes/novo" icon={<UserPlus className="size-4" aria-hidden="true" />}>
              Cadastrar cliente
            </LinkButton>
          }
        />
        <p className="text-center text-caption text-fg-muted">
          Já tem clientes em outra planilha?{" "}
          <Link href="/clientes" className="rounded-xs font-semibold text-accent hover:underline">
            Consulte a lista de clientes
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <QuotePageHeader title="Novo orçamento" />
      <QuoteEditor
        customers={customers.map((customer) => ({
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          address: customer.address,
        }))}
        catalog={catalog}
        enabledLines={[...enabledLines]}
        defaultLine={defaultLine}
      />
    </div>
  );
}
