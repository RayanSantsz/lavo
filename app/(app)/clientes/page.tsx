import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus, Users } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can, orderReadScope } from "@/domain/permissions";
import { listCustomers } from "@/server/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/link-button";
import { SearchForm } from "@/components/ui/search-form";
import { Badge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/lib/format";
import { formatPhoneBR } from "@/lib/masks";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Clientes" };

interface CustomersPageProps {
  searchParams: Promise<{ q?: string; tipo?: string; pagina?: string }>;
}

export default async function CustomersPage({ searchParams }: CustomersPageProps) {
  const user = await requireUser();
  const params = await searchParams;

  const q = params.q?.trim() ?? "";
  const type = params.tipo === "PF" || params.tipo === "PJ" ? params.tipo : undefined;
  const page = Number.parseInt(params.pagina ?? "1", 10);

  const data = await listCustomers(
    user.tenantId,
    {
      q: q || undefined,
      type,
      page: Number.isFinite(page) ? page : 1,
    },
    orderReadScope(user.role, user.id),
  );
  const canWrite = can(user.role, "customers:write");

  const isFiltered = Boolean(q) || Boolean(type);

  function filterHref(nextType?: "PF" | "PJ") {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (nextType) search.set("tipo", nextType);
    const query = search.toString();
    return query ? `/clientes?${query}` : "/clientes";
  }

  const filters: Array<{ label: string; value?: "PF" | "PJ" }> = [
    { label: "Todos" },
    { label: "Pessoa física", value: "PF" },
    { label: "Pessoa jurídica", value: "PJ" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Cadastro"
        title="Clientes"
        description="Encontre o contato, confira o histórico e abra uma nova OS sem sair da ficha."
        actions={
          canWrite ? (
            <LinkButton href="/clientes/novo" icon={<Plus className="size-4" aria-hidden="true" />}>
              Novo cliente
            </LinkButton>
          ) : undefined
        }
      />

      <section className="flex flex-col gap-3" aria-label="Busca e filtros de clientes">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchForm
            basePath="/clientes"
            defaultValue={q}
            placeholder="Nome, e-mail, cidade ou telefone"
            label="Buscar clientes"
            params={{ tipo: type }}
          />
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por tipo">
            {filters.map((filter) => {
              const active = type === filter.value;
              return (
                <Link
                  key={filter.label}
                  href={filterHref(filter.value)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-pill border px-4 text-body font-semibold transition-fast",
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-control-border bg-surface text-fg-soft hover:bg-surface-hover hover:text-fg",
                  )}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
        </div>
        <p className="text-caption text-fg-muted tabular" aria-live="polite">
          {data.total} {data.total === 1 ? "cliente encontrado" : "clientes encontrados"}
          {isFiltered ? " com os filtros atuais" : ""}.
        </p>
      </section>

      {data.total === 0 ? (
        isFiltered ? (
          <EmptyState
            icon={Users}
            title="Nenhum cliente encontrado"
            description="Ajuste a busca ou remova o filtro de tipo para ver todos os clientes."
            action={
              <LinkButton href="/clientes" variant="secondary">
                Limpar filtros
              </LinkButton>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="Nenhum cliente cadastrado"
            description="Cadastre o primeiro cliente para criar orçamentos e ordens de serviço."
            action={
              canWrite ? (
                <LinkButton href="/clientes/novo" icon={<Plus className="size-4" aria-hidden="true" />}>
                  Novo cliente
                </LinkButton>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="hidden md:block">
            <TableWrap>
              <Table caption="Clientes cadastrados">
                <THead>
                  <TR>
                    <TH>Cliente</TH>
                    <TH>Contato</TH>
                    <TH>Ordens</TH>
                    <TH className="hidden lg:table-cell">LGPD</TH>
                    <TH className="hidden lg:table-cell">Última OS</TH>
                    <TH>
                      <span className="sr-only">Abrir</span>
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  {data.items.map((customer) => (
                    <TR key={customer.id} interactive>
                      <TD>
                        <Link href={`/clientes/${customer.id}`} className="group block rounded-field">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-semibold text-fg group-hover:text-accent">
                              {customer.name}
                            </span>
                            <Badge tone={customer.type === "PJ" ? "info" : "neutral"} dot={false}>
                              {customer.type}
                            </Badge>
                          </span>
                          <span className="mt-0.5 block truncate text-caption text-fg-soft">
                            {customer.email ?? "Sem e-mail"}
                          </span>
                        </Link>
                      </TD>
                      <TD>
                        <span className="block text-fg tabular">{formatPhoneBR(customer.phone)}</span>
                        <span className="block truncate text-caption text-fg-soft">
                          {[customer.district, customer.city].filter(Boolean).join(" · ") || "Sem endereço"}
                        </span>
                      </TD>
                      <TD>
                        <span className="font-semibold text-fg tabular">{customer.ordersCount}</span>
                        {customer.openOrders > 0 ? (
                          <span className="block text-caption text-accent">{customer.openOrders} em aberto</span>
                        ) : (
                          <span className="block text-caption text-fg-muted">Nenhuma aberta</span>
                        )}
                      </TD>
                      <TD className="hidden lg:table-cell">
                        <Badge tone={customer.consent ? "success" : "warning"} dot>
                          {customer.consent ? "Autorizado" : "Pendente"}
                        </Badge>
                      </TD>
                      <TD className="hidden tabular lg:table-cell">
                        {customer.lastOrderAt ? formatDate(customer.lastOrderAt) : "—"}
                      </TD>
                      <TD align="right">
                        <Link
                          href={`/clientes/${customer.id}`}
                          aria-label={`Abrir cliente ${customer.name}`}
                          className="inline-flex size-11 items-center justify-center rounded-pill text-fg-muted transition-fast hover:bg-surface-hover hover:text-fg sm:size-9"
                        >
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </Link>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          </div>

          <ul className="flex flex-col gap-2 md:hidden">
            {data.items.map((customer) => (
              <li key={customer.id}>
                <Link
                  href={`/clientes/${customer.id}`}
                  className="card-surface flex flex-col gap-2 p-4 transition-fast hover:border-border-strong"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-body font-semibold text-fg">{customer.name}</span>
                        <Badge tone={customer.type === "PJ" ? "info" : "neutral"} dot={false}>
                          {customer.type}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-caption text-fg-soft">
                        {customer.email ?? "Sem e-mail"}
                      </span>
                    </span>
                    <ChevronRight className="mt-1 size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-soft">
                    <span className="tabular">{formatPhoneBR(customer.phone)}</span>
                    <span>
                      {[customer.district, customer.city].filter(Boolean).join(" · ") || "Sem endereço"}
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="text-caption text-fg-muted">
                      {customer.ordersCount} {customer.ordersCount === 1 ? "ordem" : "ordens"}
                      {customer.lastOrderAt ? ` · última ${formatDate(customer.lastOrderAt)}` : ""}
                    </span>
                    <Badge tone={customer.consent ? "success" : "warning"} dot={false}>
                      {customer.consent ? "LGPD ok" : "LGPD pendente"}
                    </Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={data.page}
            pageCount={data.pageCount}
            total={data.total}
            basePath="/clientes"
            params={{ q: q || undefined, tipo: type }}
          />
        </>
      )}
    </div>
  );
}
