import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Home,
  ImageIcon,
  MapPin,
  Megaphone,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Quote as QuoteIcon,
  Sofa,
  Star,
  Truck,
  Users,
  Wallet,
  Wind,
} from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getCustomerDetail, getTenant, getWorkOrderDetail, listEquipment, listMaintenanceContracts } from "@/server/data/queries";
import { isActiveStatus } from "@/domain/work-order/status";
import { quoteNumberLabel, workOrderNumberLabel } from "@/domain/quote";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { Badge, QuoteStatusBadge, StatusBadge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { DeleteCustomerButton } from "@/components/feature/customers/delete-customer";
import { CustomerMenu } from "@/components/feature/customers/customer-menu";
import { AddressMap } from "@/components/feature/maps/address-map";
import { formatBRL, formatDate, formatDateTime, initials } from "@/lib/format";
import { formatDocument, formatPhoneBR, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Perfil do cliente" };

const TABS = [
  { key: "resumo", label: "Resumo" },
  { key: "ordens", label: "Ordens de serviço" },
  { key: "orcamentos", label: "Orçamentos" },
  { key: "anexos", label: "Anexos" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function addMonths(value: string, months: number) {
  const date = new Date(value);
  date.setMonth(date.getMonth() + months);
  return date.toISOString();
}

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; criado?: string; salvo?: string; excluido?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const detail = await getCustomerDetail(user.tenantId, id);

  if (!detail) notFound();

  const { customer, orders, quotes } = detail;
  const [equipmentPage, contractPage, tenant] = await Promise.all([
    listEquipment(user.tenantId, { customerId: customer.id }),
    listMaintenanceContracts(user.tenantId, { customerId: customer.id }),
    getTenant(user.tenantId),
  ]);
  const showClimatizacao = (tenant?.segments ?? ["estofados"]).includes("climatizacao");
  const activeContracts = contractPage.items.filter((contract) => contract.status === "ativa");
  const canWrite = can(user.role, "customers:write");
  const canDelete = can(user.role, "customers:delete");
  const canQuote = can(user.role, "quotes:write");
  const canOrder = can(user.role, "orders:write");

  const activeTab: TabKey = TABS.some((tab) => tab.key === query.aba) ? (query.aba as TabKey) : "resumo";

  const openOrders = orders.filter((order) => isActiveStatus(order.status)).length;
  const deliveredOrders = orders.filter((order) => order.status === "entregue");
  const investedCents = deliveredOrders.reduce((sum, order) => sum + order.totalCents, 0);

  const phoneDigits = onlyDigits(customer.phone);
  const whatsappHref = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
    `Olá, ${customer.name.split(" ")[0]}! Aqui é a equipe da Lavô.`,
  )}`;
  const mapsHref = customer.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        [
          customer.address.street,
          customer.address.number,
          customer.address.district,
          customer.address.city,
          customer.address.state,
        ]
          .filter(Boolean)
          .join(", "),
      )}`
    : null;

  const documentLabel = customer.document
    ? `${customer.type === "PJ" ? "CNPJ" : "CPF"} ${formatDocument(customer.document)}`
    : customer.type === "PJ"
      ? "CNPJ não informado"
      : "CPF não informado";

  const latestOrder = orders[0];
  const latestOrderDetail = latestOrder ? await getWorkOrderDetail(user.tenantId, latestOrder.id) : null;
  const latestPhotos = latestOrderDetail?.photos ?? [];
  const realBefore = latestPhotos.find((photo) => photo.kind === "antes" && !photo.key.startsWith("seed/"));
  const realAfter = latestPhotos.find((photo) => photo.kind === "depois" && !photo.key.startsWith("seed/"));
  const hasRealPhotos = Boolean(realBefore && realAfter);

  const lastServiceAt = latestOrder?.createdAt;
  const isRecurring = orders.length + quotes.length >= 2;
  const isDemoProfile = customer.name.toLowerCase().includes("fernanda");

  const preferenceText =
    [latestOrder?.piecesLabel, customer.notes?.trim()].filter(Boolean).join(" · ") ||
    "Nenhuma preferência registrada. Use as observações do cadastro para guardar detalhes do atendimento.";

  const timeline: Array<{
    id: string;
    date: string;
    title: string;
    description: string;
    kind: "order" | "quote" | "reminder";
    done: boolean;
    href: string;
  }> = [
    ...orders.slice(0, 3).map((order) => ({
      id: `order-${order.id}`,
      date: order.createdAt,
      title: `Ordem de serviço #${order.number} ${order.status === "entregue" ? "concluída" : "em andamento"}`,
      description: `${order.piecesLabel} — ${formatBRL(order.totalCents)}`,
      kind: "order" as const,
      done: order.status === "entregue",
      href: `/ordens/${order.id}`,
    })),
    ...quotes.slice(0, 2).map((quote) => ({
      id: `quote-${quote.id}`,
      date: quote.createdAt,
      title: `Orçamento ${quoteNumberLabel(quote.number)} ${quote.status === "aprovado" ? "aprovado" : "registrado"}`,
      description: `${quote.itemsCount} ${quote.itemsCount === 1 ? "item" : "itens"} — ${formatBRL(quote.totalCents)}`,
      kind: "quote" as const,
      done: quote.status === "aprovado",
      href: `/orcamentos/${quote.id}`,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4);

  if (deliveredOrders.length > 0 && lastServiceAt) {
    timeline.push({
      id: "reminder",
      date: addMonths(lastServiceAt, 6),
      title: "Lembrete: nova higienização",
      description: "Sugestão de retorno 6 meses após o último serviço concluído.",
      kind: "reminder",
      done: false,
      href: `/ordens/nova?cliente=${customer.id}`,
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <Link
          href="/clientes"
          aria-label="Voltar para clientes"
          className="inline-flex size-11 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
        >
          <ArrowLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </Link>
        <h1 className="text-title font-extrabold text-fg">Perfil do cliente</h1>
      </header>

      {query.criado || query.salvo ? (
        <div role="status" className="flex items-start gap-3 rounded-card border border-success/30 bg-tone-success px-4 py-3 text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-body font-semibold">Cliente salvo</p>
            <p className="text-caption">Os dados já estão atualizados neste perfil.</p>
          </div>
        </div>
      ) : null}

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {isDemoProfile ? (
              <Image
                src="/demo/cliente-fernanda.jpg"
                alt={`Foto de ${customer.name}`}
                width={112}
                height={112}
                className="size-20 shrink-0 rounded-pill border border-border object-cover sm:size-24"
              />
            ) : (
              <span
                className="flex size-20 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-title font-extrabold text-accent sm:size-24"
                aria-hidden="true"
              >
                {initials(customer.name)}
              </span>
            )}

            <div className="min-w-0">
              <h2 className="text-title font-extrabold text-fg">{customer.name}</h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral" dot={false}>
                  <Home className="size-3" aria-hidden="true" />
                  {customer.type === "PJ" ? "Comercial" : "Residencial"}
                </Badge>
                <Badge tone="accent" dot={false}>
                  {isRecurring ? "Cliente recorrente" : "Primeiro contato"}
                </Badge>
                {customer.document ? (
                  <span className="text-caption text-fg-muted">{documentLabel}</span>
                ) : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-fg-soft">
                <a href={`tel:+${phoneDigits}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-field hover:text-fg">
                  <Phone className="size-4 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                  {formatPhoneBR(customer.phone)}
                </a>
                <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-field hover:text-fg"
                >
                  <MessageCircle className="size-4 text-success" strokeWidth={1.8} aria-hidden="true" />
                  {formatPhoneBR(customer.phone)}
                </a>
                <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                {customer.address ? (
                  <a
                    href={mapsHref ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-field hover:text-fg"
                  >
                    <MapPin className="size-4 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                    {customer.address.district}, {customer.address.city}
                  </a>
                ) : (
                  <span className="inline-flex min-h-9 items-center gap-1.5 text-fg-muted">
                    <MapPin className="size-4" aria-hidden="true" />
                    Sem endereço
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canQuote ? (
              <LinkButton
                href={`/orcamentos/novo?cliente=${customer.id}`}
                icon={<FileText className="size-4" aria-hidden="true" />}
                className="flex-1 sm:flex-none"
              >
                Novo orçamento
              </LinkButton>
            ) : null}
            {canWrite ? (
              <a
                href={`/api/clientes/${customer.id}/exportar`}
                aria-label="Exportar dados do cliente (LGPD)"
                title="Exportar dados do cliente (LGPD)"
                download
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-control-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
              >
                <Download className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </a>
            ) : null}
            <CustomerMenu
              customerId={customer.id}
              customerName={customer.name}
              whatsappHref={whatsappHref}
              canWrite={canWrite}
              canOrder={canOrder}
              canQuote={canQuote}
            />
          </div>
        </div>

        <nav aria-label="Seções do cliente" className="mt-4 border-t border-border pt-1">
          <ul className="flex flex-wrap gap-x-5">
            {TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <li key={tab.key}>
                  <Link
                    href={`/clientes/${customer.id}?aba=${tab.key}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-11 items-center border-b-2 text-body font-semibold transition-fast",
                      active
                        ? "border-accent text-fg"
                        : "border-transparent text-fg-soft hover:border-border-strong hover:text-fg",
                    )}
                  >
                    {tab.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </Card>

      {activeTab === "resumo" ? (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-[1.55fr_1fr_1fr]">
            <Card className="p-4 lg:col-start-1 lg:row-start-1">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <Clock className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                Linha do tempo do cliente
              </h2>
              {timeline.length === 0 ? (
                <p className="mt-3 text-body text-fg-muted">Nenhum evento registrado ainda.</p>
              ) : (
                <ol className="mt-4 flex flex-col">
                  {timeline.map((entry, index) => {
                    const Icon =
                      entry.kind === "quote"
                        ? FileText
                        : entry.kind === "reminder"
                          ? CalendarClock
                          : entry.done
                            ? Check
                            : Clock;
                    return (
                      <li key={entry.id} className="relative flex gap-3 pb-5 last:pb-0">
                        {index < timeline.length - 1 ? (
                          <span className="absolute top-8 bottom-0 left-4 w-px bg-border" aria-hidden="true" />
                        ) : null}
                        <span
                          className={cn(
                            "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-pill",
                            entry.done ? "bg-accent text-on-primary" : "bg-accent-soft text-accent",
                          )}
                          aria-hidden="true"
                        >
                          <Icon className="size-4" strokeWidth={2} />
                        </span>
                        <div className="min-w-0 pt-0.5">
                          <p className="text-caption text-fg-muted">{formatDate(entry.date)}</p>
                          <Link href={entry.href} className="block rounded-field text-body font-semibold text-fg hover:text-accent">
                            {entry.title}
                          </Link>
                          <p className="text-caption text-fg-soft">{entry.description}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>

            <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { icon: Users, value: String(orders.length), label: "atendimentos" },
                  { icon: Wallet, value: formatBRL(investedCents, { compact: true }).replace("R$", "").trim(), label: "investidos (R$)" },
                  {
                    icon: CalendarClock,
                    value: lastServiceAt ? formatDate(lastServiceAt).slice(0, 5) : "—",
                    label: "último serviço",
                  },
                ].map((tile) => (
                  <div key={tile.label} className="rounded-card border border-accent/20 bg-accent-soft p-3">
                    <tile.icon className="size-4 text-accent" strokeWidth={1.8} aria-hidden="true" />
                    <p className="mt-2 truncate text-heading font-extrabold text-fg tabular">{tile.value}</p>
                    <p className="text-caption text-fg-soft">{tile.label}</p>
                  </div>
                ))}
              </div>

              <Card className="p-4">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <Sofa className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Preferências de serviço
                </h2>
                <div className="mt-3 flex items-start justify-between gap-2 rounded-field bg-accent-soft px-3 py-2.5">
                  <p className="text-body text-fg">{preferenceText}</p>
                  {canWrite ? (
                    <Link
                      href={`/clientes/${customer.id}/editar`}
                      aria-label="Editar preferências e observações"
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-field text-accent hover:bg-surface/60"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </Card>

              {customer.address ? (
                <Card className="p-4">
                  <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                    <MapPin className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                    Localização
                  </h2>
                  <p className="mt-1 text-caption text-fg-soft">
                    {customer.address.street}, {customer.address.number} · {customer.address.district}
                  </p>
                  <AddressMap address={customer.address} className="mt-3" height={196} />
                </Card>
              ) : null}

              {showClimatizacao ? (
                <Card className="p-4">
                  <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                    <Wind className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                    Climatização
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-field border border-border p-3">
                      <p className="text-caption text-fg-muted">Equipamentos</p>
                      <p className="text-title font-extrabold text-fg tabular">{equipmentPage.total}</p>
                    </div>
                    <div className="rounded-field border border-border p-3">
                      <p className="text-caption text-fg-muted">Contratos ativos</p>
                      <p className="text-title font-extrabold text-fg tabular">{activeContracts.length}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/equipamentos?q=${encodeURIComponent(customer.name)}`} className="inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-accent hover:underline">
                      Ver equipamentos <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                    {canWrite ? (
                      <Link href={`/contratos/novo`} className="inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-accent hover:underline">
                        Novo contrato <Plus className="size-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </Card>
              ) : null}
            </div>

            <div className="flex flex-col gap-4 lg:col-start-3 lg:row-span-2 lg:row-start-1">
              <Card className="p-4">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <Bell className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Lembretes e ações
                </h2>
                <ul className="mt-3 flex flex-col gap-2">
                  <li>
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-11 items-center gap-3 rounded-field bg-accent-soft px-3 py-2.5 text-fg transition-fast hover:bg-accent-soft/70"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface text-success">
                        <MessageCircle className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-body font-medium">Enviar cuidados pós-limpeza pelo WhatsApp</span>
                      <ArrowRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <Link
                      href={`/ordens/nova?cliente=${customer.id}`}
                      className="flex min-h-11 items-center gap-3 rounded-field bg-accent-soft px-3 py-2.5 text-fg transition-fast hover:bg-accent-soft/70"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface text-accent">
                        <CalendarClock className="size-4" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-body font-medium">
                        Agendar retorno
                        <span className="block text-caption font-normal text-fg-soft">
                          manutenção ou impermeabilização
                        </span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                    </Link>
                  </li>
                  {openOrders > 0 ? (
                    <li>
                      <Link
                        href={`/ordens?q=${encodeURIComponent(customer.name)}`}
                        className="flex min-h-11 items-center gap-3 rounded-field bg-accent-soft px-3 py-2.5 text-fg transition-fast hover:bg-accent-soft/70"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface text-accent">
                          <Truck className="size-4" strokeWidth={1.8} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 text-body font-medium">
                          Acompanhar {openOrders} {openOrders === 1 ? "OS em aberto" : "OS em aberto"}
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                      </Link>
                    </li>
                  ) : null}
                </ul>

                {canDelete ? (
                  <div className="mt-3 border-t border-border pt-3">
                    <p className="mb-2 text-caption font-semibold tracking-[0.08em] text-fg-muted uppercase">
                      Administrar cadastro
                    </p>
                    <DeleteCustomerButton customerId={customer.id} customerName={customer.name} />
                  </div>
                ) : null}
              </Card>

              <Card className="p-4">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <Megaphone className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Comunicação e consentimento
                </h2>
                <div className="mt-3 rounded-field border border-border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-body font-semibold text-fg">Autoriza comunicações</p>
                      <p className="text-caption text-fg-soft">
                        Pode receber lembretes, ofertas e novidades da Lavô.
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-pill transition-fast",
                        customer.consent.granted ? "bg-accent" : "bg-border-strong",
                      )}
                    >
                      <span
                        className={cn(
                          "size-5 rounded-pill bg-surface shadow-e1 transition-fast",
                          customer.consent.granted ? "translate-x-5.5" : "translate-x-0.5",
                        )}
                      />
                    </span>
                  </div>
                  <p className="mt-1.5 text-caption text-fg-muted">
                    {customer.consent.granted
                      ? `Autorizado em ${customer.consent.at ? formatDate(customer.consent.at) : "data não registrada"}${
                          customer.consent.source ? ` · origem ${customer.consent.source}` : ""
                        }.`
                      : "Sem consentimento registrado. Use o contato apenas para serviços já contratados."}
                  </p>
                  {canWrite ? (
                    <Link
                      href={`/clientes/${customer.id}/editar`}
                      className="mt-2 inline-flex min-h-9 items-center text-caption font-semibold text-accent hover:underline"
                    >
                      Alterar consentimento
                    </Link>
                  ) : null}

                  <div className="mt-3 border-t border-border pt-3">
                    <p className="text-caption font-semibold text-fg-soft">Canais preferidos</p>
                    <ul className="mt-2 flex flex-col gap-2">
                      {[
                        { label: "WhatsApp", active: Boolean(phoneDigits) },
                        { label: "E-mail", active: Boolean(customer.email) },
                      ].map((channel) => (
                        <li key={channel.label} className="flex items-center gap-2 text-body text-fg">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-xs border",
                              channel.active
                                ? "border-accent bg-accent text-on-primary"
                                : "border-control-border bg-surface",
                            )}
                          >
                            {channel.active ? <Check className="size-3" strokeWidth={3} /> : null}
                          </span>
                          {channel.label}
                          <span className="text-caption text-fg-muted">
                            {channel.active ? "preferido" : "não informado"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-caption text-fg-muted">
                      Preferências registradas no cadastro do cliente.
                    </p>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <Star className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Satisfação
                </h2>
                {isDemoProfile ? (
                  <>
                    <div className="mt-2 flex items-baseline gap-2">
                      <p className="text-display font-extrabold text-fg tabular">5.0</p>
                      <span className="flex items-center gap-0.5" aria-label="5 de 5 estrelas">
                        {Array.from({ length: 5 }).map((_, index) => (
                          <Star key={index} className="size-4 fill-accent text-accent" aria-hidden="true" />
                        ))}
                      </span>
                    </div>
                    <div className="mt-3 rounded-field bg-accent-soft p-3">
                      <QuoteIcon className="size-4 text-accent" strokeWidth={1.8} aria-hidden="true" />
                      <p className="mt-1 text-body text-fg">
                        Serviço impecável! O sofá ficou como novo, a equipe foi pontual, cuidadosa e muito atenciosa.
                      </p>
                      <p className="mt-2 text-caption text-fg-soft">
                        {customer.name} · avaliação de demonstração
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="mt-3 rounded-field border border-dashed border-border px-3 py-6 text-center">
                    <Star className="mx-auto size-5 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                    <p className="mt-2 text-body font-semibold text-fg">Ainda sem avaliação</p>
                    <p className="text-caption text-fg-soft">
                      A satisfação é coletada depois da entrega. Envie o link de avaliação pelo WhatsApp quando a OS for
                      concluída.
                    </p>
                  </div>
                )}
              </Card>
            </div>

            <Card className="p-4 lg:col-span-2 lg:col-start-1 lg:row-start-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <ImageIcon className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Última limpeza — Antes e depois
                </h2>
                {latestOrder ? (
                  <Link href={`/ordens/${latestOrder.id}`} className="rounded-field text-caption text-fg-muted hover:text-accent">
                    Ordem #{latestOrder.number} · {formatDate(latestOrder.createdAt)}
                  </Link>
                ) : null}
              </div>

              {latestOrder ? (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <figure className="relative overflow-hidden rounded-card border border-border">
                      {hasRealPhotos && realBefore ? (
                        <Image
                          src={`/api/fotos/${realBefore.id}`}
                          alt={`Antes da limpeza — ${latestOrder.piecesLabel}`}
                          width={640}
                          height={420}
                          unoptimized
                          className="aspect-[4/3] w-full object-cover"
                        />
                      ) : (
                        <Image
                          src="/demo/antes-cliente.jpg"
                          alt="Sofá antes da limpeza (imagem de demonstração)"
                          width={640}
                          height={420}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      )}
                      <figcaption className="absolute bottom-2 left-2 rounded-pill bg-fg/85 px-2.5 py-1 text-caption font-semibold text-canvas">
                        Antes
                      </figcaption>
                    </figure>
                    <figure className="relative overflow-hidden rounded-card border border-border">
                      {hasRealPhotos && realAfter ? (
                        <Image
                          src={`/api/fotos/${realAfter.id}`}
                          alt={`Depois da limpeza — ${latestOrder.piecesLabel}`}
                          width={640}
                          height={420}
                          unoptimized
                          className="aspect-[4/3] w-full object-cover"
                        />
                      ) : (
                        <Image
                          src="/demo/depois-cliente.jpg"
                          alt="Sofá depois da limpeza (imagem de demonstração)"
                          width={640}
                          height={420}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      )}
                      <figcaption className="absolute bottom-2 left-2 rounded-pill bg-accent px-2.5 py-1 text-caption font-semibold text-on-primary">
                        Depois
                      </figcaption>
                    </figure>
                  </div>
                  <p className="mt-2 text-caption text-fg-muted">
                    {hasRealPhotos
                      ? "Fotos anexadas na OS mais recente."
                      : "Imagens de demonstração. As fotos reais aparecem quando a equipe anexa antes e depois na OS."}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-body text-fg-muted">
                  Nenhum atendimento registrado. As fotos aparecem depois da primeira OS.
                </p>
              )}
            </Card>
          </div>
        </>
      ) : null}

      {activeTab === "ordens" ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-0">
            <div>
              <h2 className="text-heading font-bold text-fg">Ordens de serviço</h2>
              <p className="text-caption text-fg-soft">
                {orders.length} {orders.length === 1 ? "ordem" : "ordens"} · {openOrders} em aberto
              </p>
            </div>
            {canOrder ? (
              <LinkButton href={`/ordens/nova?cliente=${customer.id}`} size="sm" icon={<Plus className="size-4" aria-hidden="true" />}>
                Nova OS
              </LinkButton>
            ) : null}
          </div>

          {orders.length === 0 ? (
            <EmptyState
              compact
              icon={Truck}
              title="Nenhuma OS para este cliente"
              description="Quando a primeira ordem for criada, ela aparece aqui com status e prazo."
              className="mt-4 border-0 shadow-none"
            />
          ) : (
            <>
              <div className="mt-4 hidden overflow-hidden rounded-b-card md:block">
                <TableWrap className="rounded-none border-x-0 border-b-0">
                  <Table caption={`Ordens de serviço de ${customer.name}`}>
                    <THead>
                      <TR>
                        <TH>OS / peças</TH>
                        <TH>Status</TH>
                        <TH>Prazo</TH>
                        <TH align="right">Total</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {orders.map((order) => (
                        <TR key={order.id} interactive>
                          <TD>
                            <Link href={`/ordens/${order.id}`} className="block rounded-field">
                              <span className="font-semibold text-fg">{workOrderNumberLabel(order.number)}</span>
                              <span className="mt-0.5 block truncate text-caption text-fg-soft">{order.piecesLabel}</span>
                            </Link>
                          </TD>
                          <TD>
                            <StatusBadge status={order.displayStatus} />
                          </TD>
                          <TD className="tabular">{formatDate(order.deadline)}</TD>
                          <TD align="right" className="font-semibold text-fg tabular">
                            {formatBRL(order.totalCents, { compact: true })}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              </div>
              <ul className="flex flex-col divide-y divide-border px-4 md:hidden">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link href={`/ordens/${order.id}`} className="flex items-start justify-between gap-3 py-3">
                      <span className="min-w-0">
                        <span className="block text-body font-semibold text-fg">{workOrderNumberLabel(order.number)}</span>
                        <span className="block truncate text-caption text-fg-soft">{order.piecesLabel}</span>
                        <span className="mt-0.5 block text-caption text-fg-muted tabular">Prazo {formatDate(order.deadline)}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1.5">
                        <StatusBadge status={order.displayStatus} />
                        <span className="text-caption font-semibold text-fg tabular">
                          {formatBRL(order.totalCents, { compact: true })}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      ) : null}

      {activeTab === "orcamentos" ? (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-heading font-bold text-fg">Orçamentos</h2>
              <p className="text-caption text-fg-soft">
                {quotes.length} {quotes.length === 1 ? "orçamento" : "orçamentos"} ·{" "}
                {quotes.filter((quote) => quote.status === "aprovado").length} aprovados
              </p>
            </div>
            {canQuote ? (
              <LinkButton href={`/orcamentos/novo?cliente=${customer.id}`} size="sm" variant="secondary">
                Novo orçamento
              </LinkButton>
            ) : null}
          </div>

          {quotes.length === 0 ? (
            <EmptyState
              compact
              icon={FileText}
              title="Nenhum orçamento enviado"
              description="Crie um orçamento para registrar valores antes de abrir a OS."
              className="mt-4 border-0 shadow-none"
            />
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {quotes.map((quote) => (
                <li key={quote.id} className="flex items-start justify-between gap-3 py-3">
                  <Link href={`/orcamentos/${quote.id}`} className="min-w-0 flex-1 rounded-field">
                    <span className="block text-body font-semibold text-fg">{quoteNumberLabel(quote.number)}</span>
                    <span className="block truncate text-caption text-fg-soft tabular">
                      Validade {formatDate(quote.validUntil)} · {formatBRL(quote.totalCents)}
                    </span>
                  </Link>
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <QuoteStatusBadge status={quote.status} />
                    {quote.workOrderId ? (
                      <Link
                        href={`/ordens/${quote.workOrderId}`}
                        className="inline-flex min-h-9 items-center text-caption font-semibold text-accent hover:underline"
                      >
                        Abrir OS
                      </Link>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {activeTab === "anexos" ? (
        <Card className="p-4">
          <h2 className="text-heading font-bold text-fg">Anexos</h2>
          <p className="text-caption text-fg-soft">Fotos e documentos vinculados ao cliente e às ordens.</p>
          {latestPhotos.length > 0 ? (
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {latestPhotos.map((photo) => (
                <li key={photo.id}>
                  <Image
                    src={`/api/fotos/${photo.id}`}
                    alt={`Foto ${photo.kind} da OS ${latestOrder ? workOrderNumberLabel(latestOrder.number) : ""}`}
                    width={480}
                    height={360}
                    unoptimized
                    className="aspect-[4/3] w-full rounded-card border border-border object-cover"
                  />
                  <p className="mt-1 text-caption text-fg-muted">
                    {photo.kind} · {formatDateTime(photo.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={ImageIcon}
              title="Nenhum anexo real"
              description="As fotos enviadas na OS aparecem aqui. Neste cliente, apenas imagens de demonstração estão disponíveis."
              className="mt-4 border-0 shadow-none"
            />
          )}
        </Card>
      ) : null}
    </div>
  );
}
