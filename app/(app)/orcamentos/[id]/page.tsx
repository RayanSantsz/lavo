import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowRight, CalendarClock, Camera, Check, FileText, MapPin, User } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getBilling, getQuoteDetail } from "@/server/data/queries";
import { can } from "@/domain/permissions";
import { QUOTE_STATUS_CONFIG, effectiveQuoteStatus, itemSubtotal, quoteNumberLabel } from "@/domain/quote";
import { dateKey, formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { formatPhoneBR, formatQuantidade } from "@/lib/masks";
import type { PhotoKind, ServiceCategory } from "@/domain/entities";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader, Divider } from "@/components/ui/page-header";
import { QuoteStatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { QuoteActions, PublicLinkField } from "@/components/feature/quotes/quote-actions";

export const metadata: Metadata = { title: "Orçamento" };

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  lavagem: "Higienização / lavagem",
  reforma: "Reforma",
  impermeabilizacao: "Impermeabilização",
  outro: "Outro",
};

const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  antes: "Antes",
  depois: "Depois",
  detalhe: "Detalhe",
};

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function QuoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ salvo?: string | string[] }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const saved = firstValue(query.salvo) === "1";

  const detail = await getQuoteDetail(user.tenantId, id);

  if (!detail) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumb={[{ label: "Orçamentos", href: "/orcamentos" }, { label: "Não encontrado" }]}
          title="Orçamento não encontrado"
        />
        <EmptyState
          icon={FileText}
          title="Este orçamento não está disponível"
          description="Ele pode ter sido removido ou pertence a outra empresa. Volte para a lista e escolha outro orçamento."
          action={<LinkButton href="/orcamentos">Ver orçamentos</LinkButton>}
        />
      </div>
    );
  }

  const { quote, customer, workOrderId, photos } = detail;
  const status = effectiveQuoteStatus(quote);
  const statusConfig = QUOTE_STATUS_CONFIG[status];
  const subtotalCents = quote.items.reduce((total, item) => total + itemSubtotal(item), 0);
  const expired = status === "expirado";

  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3001";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  const publicUrl = `${protocol}://${host}/orcamento/${quote.publicToken}`;

  const canSend = can(user.role, "quotes:send");
  const canConvert = can(user.role, "orders:write");

  const billing = await getBilling(user.tenantId).catch(() => null);
  const orderLimitReached = billing
    ? billing.usage.workOrders >= billing.plan.limits.workOrdersPerMonth
    : false;

  const diffDays = Math.round(
    (new Date(`${dateKey(quote.validUntil)}T00:00:00Z`).getTime() - new Date(`${dateKey(new Date())}T00:00:00Z`).getTime()) /
      86_400_000,
  );
  const validityNote =
    status === "enviado"
      ? diffDays > 1
        ? `Faltam ${diffDays} dias de validade`
        : diffDays === 1
          ? "Vence amanhã"
          : diffDays === 0
            ? "Vence hoje"
            : "Validade vencida"
      : null;

  const timeline: Array<{ label: string; at: string }> = [
    { label: "Criado", at: quote.createdAt },
    ...(quote.sentAt ? [{ label: "Enviado ao cliente", at: quote.sentAt }] : []),
    ...(quote.approvedAt ? [{ label: "Aprovado pelo cliente", at: quote.approvedAt }] : []),
  ];

  const address = customer.address;
  const addressLabel = address
    ? [address.street, address.number].filter(Boolean).join(", ")
    : "";
  const cityLabel = address ? [address.district, address.city].filter(Boolean).join(" · ") : "";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Orçamentos", href: "/orcamentos" }, { label: quoteNumberLabel(quote.number) }]}
        title={quoteNumberLabel(quote.number)}
        description={`${customer.name} · criado em ${formatDate(quote.createdAt)} · ${statusConfig.label.toLowerCase()}`}
        actions={
          <QuoteActions
            quoteId={quote.id}
            quoteNumber={quote.number}
            status={status}
            publicUrl={publicUrl}
            customerName={customer.name}
            customerPhone={customer.phone}
            totalCents={quote.totalCents}
            validUntil={quote.validUntil}
            workOrderId={workOrderId}
            canSend={canSend}
            canConvert={canConvert}
          />
        }
      />

      {saved ? (
        <div role="status" className="flex flex-wrap items-start gap-3 rounded-card border border-success/30 bg-tone-success px-4 py-3">
          <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-fg">Orçamento salvo</p>
            <p className="text-caption text-fg-soft">
              {status === "rascunho"
                ? "Revise os itens e clique em “Enviar ao cliente” para liberar o link de aprovação."
                : "O link público já mostra os valores atualizados."}
            </p>
          </div>
        </div>
      ) : null}

      {expired ? (
        <div role="status" className="flex flex-wrap items-start gap-3 rounded-card border border-warning/40 bg-tone-warning px-4 py-3">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.8} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-warning">Orçamento expirado em {formatDate(quote.validUntil)}</p>
            <p className="text-caption text-fg-soft">
              O cliente vê o aviso de expiração no link e não consegue aprovar. Para reapresentar a proposta, crie um novo
              orçamento com validade atualizada.
            </p>
          </div>
          <LinkButton href="/orcamentos/novo" variant="secondary" size="sm">
            Novo orçamento
          </LinkButton>
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <Card className="p-5">
            <CardHeader
              title="Itens do orçamento"
              description={`${quote.items.length} ${quote.items.length === 1 ? "item" : "itens"} · valores em reais`}
              action={<QuoteStatusBadge status={status} />}
            />

            <ul className="mt-4 flex flex-col divide-y divide-border">
              {quote.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-body font-semibold text-fg">{item.description}</p>
                    <p className="text-caption text-fg-soft">
                      {CATEGORY_LABEL[item.category]} · {item.quantity} × {formatBRL(item.unitPriceCents)}
                    </p>
                  </div>
                  <p className="shrink-0 text-body font-semibold text-fg tabular">{formatBRL(itemSubtotal(item))}</p>
                </li>
              ))}
            </ul>

            <Divider className="my-4" />

            <dl className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-body text-fg-soft">Subtotal</dt>
                <dd className="text-body text-fg tabular">{formatBRL(subtotalCents)}</dd>
              </div>
              {quote.travel && quote.travel.totalCents > 0 ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-body text-fg-soft">Deslocamento</dt>
                  <dd className="text-body text-fg tabular">{formatBRL(quote.travel.totalCents)}</dd>
                </div>
              ) : null}
              {quote.discountCents > 0 ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-body text-fg-soft">Desconto</dt>
                  <dd className="text-body text-fg tabular">− {formatBRL(quote.discountCents)}</dd>
                </div>
              ) : null}
              <div className="mt-1 flex items-center justify-between gap-3 rounded-field bg-accent-soft px-4 py-3">
                <dt className="text-heading font-bold text-fg">Total</dt>
                <dd className="text-display tabular">{formatBRL(quote.totalCents)}</dd>
              </div>
            </dl>
          </Card>

          {quote.notes ? (
            <Card className="p-5">
              <CardHeader title="Observações" description="Texto que aparece no PDF e no link público." />
              <p className="mt-3 whitespace-pre-line text-body text-fg-soft">{quote.notes}</p>
            </Card>
          ) : null}

          {quote.travel ? (
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent">
                  <MapPin className="size-4" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-heading font-bold text-fg">Deslocamento</h2>
                  <p className="mt-0.5 text-body text-fg-soft">Rota considerada no valor desta proposta.</p>
                </div>
              </div>
              <dl className="mt-4 flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-caption text-fg-soft">Origem</dt>
                  <dd className="min-w-0 truncate text-caption text-fg">{quote.travel.originLabel || "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-caption text-fg-soft">Destino</dt>
                  <dd className="min-w-0 truncate text-caption text-fg">{quote.travel.destinationLabel || "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-caption text-fg-soft">Distância faturável</dt>
                  <dd className="text-caption text-fg tabular">{formatQuantidade(quote.travel.billableKm)} km</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-caption text-fg-soft">Taxa por km</dt>
                  <dd className="text-caption text-fg tabular">{formatBRL(quote.travel.rateCentsPerKm)}</dd>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-2">
                  <dt className="text-body font-semibold text-fg">Total do deslocamento</dt>
                  <dd className="text-body font-semibold text-fg tabular">{formatBRL(quote.travel.totalCents)}</dd>
                </div>
              </dl>
            </Card>
          ) : null}

          <Card className="p-5">
            <CardHeader
              title="Fotos"
              description={photos.length > 0 ? `${photos.length} ${photos.length === 1 ? "anexo" : "anexos"} deste orçamento.` : "Anexos ajudam o cliente a entender o serviço."}
            />
            {photos.length === 0 ? (
              <p className="mt-3 rounded-field border border-dashed border-border bg-surface-sunken px-4 py-6 text-center text-caption text-fg-soft">
                Nenhuma foto anexada a este orçamento. As fotos de antes e depois ficam na ordem de serviço.
              </p>
            ) : (
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((photo) => (
                  <li key={photo.id}>
                    <figure>
                      <div className="aspect-square overflow-hidden rounded-field border border-border">
                        {photo.key.startsWith("seed/") ? (
                          <div className="photo-placeholder flex size-full flex-col items-center justify-center gap-1 text-fg-soft">
                            <Camera className="size-5" strokeWidth={1.8} aria-hidden="true" />
                            <span className="text-caption font-semibold">{PHOTO_KIND_LABEL[photo.kind]}</span>
                          </div>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/fotos/${photo.id}`}
                            alt={`${PHOTO_KIND_LABEL[photo.kind]} do orçamento ${quoteNumberLabel(quote.number)}`}
                            className="size-full object-cover"
                            loading="lazy"
                          />
                        )}
                      </div>
                      <figcaption className="mt-1 text-caption text-fg-muted">{PHOTO_KIND_LABEL[photo.kind]}</figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <CardHeader title="Status e histórico" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <QuoteStatusBadge status={status} />
              {workOrderId ? (
                <Link
                  href={`/ordens/${workOrderId}`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-pill text-caption font-semibold text-accent transition-fast hover:underline sm:min-h-0"
                >
                  Ver ordem de serviço
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            <p className="mt-3 flex items-start gap-2 text-caption text-fg-soft">
              <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
              <span>
                Válido até <span className="font-semibold text-fg tabular">{formatDate(quote.validUntil)}</span>
                {validityNote ? <span className="block text-fg-muted">{validityNote}</span> : null}
              </span>
            </p>

            <ol className="mt-4 flex flex-col gap-3">
              {timeline.map((event) => (
                <li key={event.label} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-pill bg-tone-accent text-accent">
                    <Check className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-body text-fg">{event.label}</span>
                    <span className="block text-caption text-fg-muted tabular">{formatDateTime(event.at)}</span>
                  </span>
                </li>
              ))}
              {!quote.sentAt ? (
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-pill border border-border bg-surface-sunken" />
                  <span className="min-w-0">
                    <span className="block text-body text-fg-soft">Aguardando envio</span>
                    <span className="block text-caption text-fg-muted">O link só aceita aprovação depois do envio.</span>
                  </span>
                </li>
              ) : null}
            </ol>
          </Card>

          <Card className="p-5">
            <CardHeader title="Cliente" />
            <Link
              href={`/clientes/${customer.id}`}
              className="mt-3 block rounded-xs text-body font-semibold text-fg hover:text-accent"
            >
              {customer.name}
            </Link>
            <div className="mt-2 flex flex-col gap-1 text-caption text-fg-soft">
              <p className="tabular">{formatPhoneBR(customer.phone) || "Telefone não informado"}</p>
              {customer.email ? <p className="truncate">{customer.email}</p> : null}
              {addressLabel ? (
                <p>
                  {addressLabel}
                  {cityLabel ? ` · ${cityLabel}` : ""}
                </p>
              ) : null}
            </div>
          </Card>

          <Card className="p-5">
            <CardHeader title="Aprovação do cliente" description="Link público gerado para este orçamento." />
            <div className="mt-3 flex flex-col gap-3">
              <PublicLinkField url={publicUrl} />
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ variant: "secondary", size: "sm", className: "self-start" })}
              >
                Ver como o cliente
              </a>
              {status === "rascunho" ? (
                <p className="rounded-field border border-border bg-surface-sunken px-3 py-2 text-caption text-fg-soft">
                  O link já existe, mas só libera a aprovação depois que o orçamento é enviado.
                </p>
              ) : null}
              {status === "aprovado" ? (
                <p className="rounded-field border border-success/30 bg-tone-success px-3 py-2 text-caption text-success">
                  Aprovado em {formatDate(quote.approvedAt ?? quote.updatedAt)}.
                  {workOrderId ? " A ordem de serviço já foi criada." : ""}
                </p>
              ) : null}
              {status === "recusado" ? (
                <p className="rounded-field border border-danger/30 bg-tone-danger px-3 py-2 text-caption text-danger">
                  O cliente recusou esta proposta. Use o WhatsApp para entender o motivo e ajustar os valores.
                </p>
              ) : null}
              {expired ? (
                <p className="rounded-field border border-warning/40 bg-tone-warning px-3 py-2 text-caption text-warning">
                  A validade venceu. Novas aprovações só depois de um novo envio com data atualizada.
                </p>
              ) : null}
            </div>
          </Card>

          {status === "aprovado" && !workOrderId ? (
            <Card className="p-5">
              <div className="flex items-start gap-2">
                <User className="mt-0.5 size-4 shrink-0 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-body font-semibold text-fg">Próximo passo: ordem de serviço</p>
                  <p className="mt-1 text-caption text-fg-soft">
                    Converta o orçamento aprovado em OS. A OS entra como aprovada, com prazo de 7 dias e um item por
                    linha — e consome 1 OS do limite mensal do plano.
                  </p>
                  {orderLimitReached ? (
                    <p className="mt-2 text-caption font-semibold text-warning">
                      Limite de OS do mês atingido. A conversão pode ser recusada; veja os planos.
                    </p>
                  ) : null}
                  <LinkButton href="/assinatura" variant="text" size="sm" className="mt-1">
                    Ver planos
                  </LinkButton>
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
