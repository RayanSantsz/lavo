import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, FileText } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getQuoteDetail, getTenant } from "@/server/data/queries";
import { effectiveQuoteStatus, itemSubtotal, quoteNumberLabel } from "@/domain/quote";
import type { ServiceCategory } from "@/domain/entities";
import { formatBRL, formatDate } from "@/lib/format";
import { formatPhoneBR, formatQuantidade } from "@/lib/masks";
import { LogoMark } from "@/components/ui/logo";
import { QuoteStatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PrintQuoteButton } from "@/components/feature/quotes/quote-actions";

export const metadata: Metadata = {
  title: "Orçamento para impressão",
  robots: { index: false, follow: false },
};

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  lavagem: "Higienização / lavagem",
  reforma: "Reforma",
  impermeabilizacao: "Impermeabilização",
  outro: "Outro",
};

export default async function QuotePdfPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getQuoteDetail(user.tenantId, id);

  if (!detail) {
    return (
      <div className="flex flex-col gap-4">
        <div className="no-print">
          <LinkButton href="/orcamentos" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden="true" />}>
            Voltar para orçamentos
          </LinkButton>
        </div>
        <EmptyState
          icon={FileText}
          title="Orçamento não encontrado"
          description="A folha de impressão só existe para orçamentos da sua empresa. Volte para a lista e escolha outro."
          action={<LinkButton href="/orcamentos">Ver orçamentos</LinkButton>}
        />
      </div>
    );
  }

  const { quote, customer } = detail;
  const tenant = await getTenant(user.tenantId);
  const status = effectiveQuoteStatus(quote);

  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3001";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  const publicUrl = `${protocol}://${host}/orcamento/${quote.publicToken}`;

  const subtotalCents = quote.items.reduce((total, item) => total + itemSubtotal(item), 0);
  const address = customer.address;
  const addressLine = address
    ? `${[address.street, address.number].filter(Boolean).join(", ")}${
        address.district ? ` · ${address.district}` : ""
      }${address.city ? ` · ${address.city}/${address.state}` : ""}`
    : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <LinkButton
          href={`/orcamentos/${quote.id}`}
          variant="secondary"
          icon={<ArrowLeft className="size-4" aria-hidden="true" />}
        >
          Voltar ao orçamento
        </LinkButton>
        <PrintQuoteButton />
      </div>

      <p className="no-print text-caption text-fg-muted">
        A folha usa o formato A4. No diálogo de impressão, escolha “Salvar como PDF” para arquivar ou enviar por e-mail.
      </p>

      <article className="print-sheet rounded-card border border-border bg-surface p-6 shadow-e1 sm:p-10">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <LogoMark tile size={44} />
            <div className="min-w-0">
              <p className="text-subtitle font-bold text-fg">{tenant?.name ?? "Sua empresa"}</p>
              {tenant ? (
                <>
                  <p className="text-caption text-fg-soft">
                    {formatPhoneBR(tenant.phone)}
                    {tenant.email ? ` · ${tenant.email}` : ""}
                  </p>
                  <p className="text-caption text-fg-muted">{tenant.document}</p>
                </>
              ) : null}
            </div>
          </div>
          <div className="sm:text-right">
            <p className="label-eyebrow">Orçamento</p>
            <p className="text-title font-bold text-fg tabular">{quoteNumberLabel(quote.number)}</p>
            <p className="text-caption text-fg-soft">Emitido em {formatDate(quote.createdAt)}</p>
          </div>
        </header>

        <div className="grid gap-4 border-b border-border py-5 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="label-eyebrow">Cliente</p>
            <p className="mt-1 text-body font-semibold text-fg">{customer.name}</p>
            {customer.phone ? <p className="text-caption text-fg-soft">{formatPhoneBR(customer.phone)}</p> : null}
            {customer.email ? <p className="break-all text-caption text-fg-soft">{customer.email}</p> : null}
            {addressLine ? <p className="text-caption text-fg-soft">{addressLine}</p> : null}
          </div>
          <div className="sm:text-right">
            <p className="label-eyebrow">Validade</p>
            <p className="mt-1 text-body font-semibold text-fg tabular">{formatDate(quote.validUntil)}</p>
            <div className="mt-2 sm:flex sm:justify-end">
              <QuoteStatusBadge status={status} />
            </div>
          </div>
        </div>

        <div className="py-5">
          <Table caption={`Itens do orçamento ${quoteNumberLabel(quote.number)}`}>
            <THead>
              <TR>
                <TH>Descrição</TH>
                <TH align="right">Qtd.</TH>
                <TH align="right">Unitário</TH>
                <TH align="right">Subtotal</TH>
              </TR>
            </THead>
            <TBody>
              {quote.items.map((item) => (
                <TR key={item.id}>
                  <TD>
                    <span className="block text-body font-semibold text-fg">{item.description}</span>
                    <span className="block text-caption text-fg-muted">{CATEGORY_LABEL[item.category]}</span>
                  </TD>
                  <TD align="right" className="tabular">
                    {item.quantity}
                  </TD>
                  <TD align="right" className="tabular">
                    {formatBRL(item.unitPriceCents)}
                  </TD>
                  <TD align="right" className="font-semibold text-fg tabular">
                    {formatBRL(itemSubtotal(item))}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>

          <div className="mt-4 flex justify-end">
            <dl className="flex w-full max-w-xs flex-col gap-2">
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
              <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
                <dt className="text-subtitle font-semibold text-fg">Total</dt>
                <dd className="text-title font-bold text-fg tabular">{formatBRL(quote.totalCents)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {quote.notes ? (
          <div className="border-t border-border py-4">
            <p className="label-eyebrow">Observações</p>
            <p className="mt-1 whitespace-pre-line text-body text-fg-soft">{quote.notes}</p>
          </div>
        ) : null}

        {quote.travel && quote.travel.totalCents > 0 ? (
          <div className="border-t border-border py-4">
            <p className="label-eyebrow">Deslocamento</p>
            <p className="mt-1 text-body text-fg-soft">
              {quote.travel.originLabel || "Base da empresa"} → {quote.travel.destinationLabel || "local do atendimento"} ·{" "}
              {formatQuantidade(quote.travel.billableKm)} km · {formatBRL(quote.travel.rateCentsPerKm)} por km
            </p>
          </div>
        ) : null}

        <div className="mt-2 rounded-field border border-border bg-surface-sunken p-4">
          <p className="label-eyebrow">Aprovação online</p>
          <p className="mt-1 text-body text-fg">Para aprovar esta proposta, acesse:</p>
          <p className="mt-2 break-all text-body font-semibold text-accent">{publicUrl}</p>
          <p className="mt-2 text-caption text-fg-soft">
            O link é pessoal e vale até {formatDate(quote.validUntil)}. Também é possível aprovar falando com a{" "}
            {tenant?.name ?? "equipe"} pelo WhatsApp.
          </p>
        </div>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-caption text-fg-muted">
          <p>
            {tenant?.name ?? "Sua empresa"}
            {tenant?.phone ? ` · ${formatPhoneBR(tenant.phone)}` : ""}
            {tenant?.email ? ` · ${tenant.email}` : ""}
          </p>
          <p>Valores em reais (BRL). Documento gerado pelo Lavô.</p>
        </footer>
      </article>

      <p className="no-print text-center text-caption text-fg-muted">
        Precisa de outra via?{" "}
        <Link href={`/orcamentos/${quote.id}`} className="rounded-xs font-semibold text-accent hover:underline">
          Volte ao orçamento
        </Link>{" "}
        para enviar por WhatsApp.
      </p>
    </div>
  );
}
