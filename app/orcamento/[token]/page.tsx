import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, FileQuestion, MapPin, MessageCircle, ShieldCheck } from "lucide-react";
import { getQuoteByToken } from "@/server/data/queries";
import { effectiveQuoteStatus, itemSubtotal, quoteNumberLabel } from "@/domain/quote";
import type { ServiceCategory } from "@/domain/entities";
import { formatBRL, formatDate, firstName } from "@/lib/format";
import { formatQuantidade, onlyDigits } from "@/lib/masks";
import { LogoMark } from "@/components/ui/logo";
import { QuoteStatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ApprovalForm } from "@/components/feature/quotes/approval-form";

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  lavagem: "Higienização / lavagem",
  reforma: "Reforma",
  impermeabilizacao: "Impermeabilização",
  outro: "Outro",
};

function companyWhatsApp(phone: string) {
  const digits = onlyDigits(phone);
  if (digits.length < 10) return undefined;
  const normalized = digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent("Olá! Estou vendo o orçamento que recebi pelo link do Lavô.")}`;
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const data = await getQuoteByToken(token).catch(() => null);
  if (!data) {
    return { title: "Orçamento não encontrado", robots: { index: false, follow: false } };
  }
  return {
    title: `${quoteNumberLabel(data.quote.number)} · ${data.tenant.name}`,
    description: `Proposta de ${data.tenant.name} com validade até ${formatDate(data.quote.validUntil)}.`,
    robots: { index: false, follow: false },
  };
}

export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getQuoteByToken(token).catch(() => null);

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <SimpleHeader />
        <main className="mx-auto flex w-full max-w-2xl flex-1 items-start px-4 py-10 sm:px-6">
          <Card className="w-full p-6 text-center sm:p-10">
            <span className="mx-auto flex size-12 items-center justify-center rounded-card bg-tone-warning text-warning">
              <FileQuestion className="size-6" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-title font-bold text-fg">Link inválido ou expirado</h1>
            <p className="mx-auto mt-2 max-w-md text-body text-fg-soft">
              Não encontramos um orçamento para este endereço. Confira se o link foi copiado por inteiro e peça um novo à
              empresa que enviou a proposta.
            </p>
            <p className="mt-4 text-caption text-fg-muted">
              Por segurança, não mostramos dados de outras propostas a partir de um link inválido.
            </p>
          </Card>
        </main>
        <SimpleFooter />
      </div>
    );
  }

  const { quote, customer, tenant } = data;
  const status = effectiveQuoteStatus(quote);
  const expired = status === "expirado";

  const subtotalCents = quote.items.reduce((total, item) => total + itemSubtotal(item), 0);
  const waHref = companyWhatsApp(tenant.phone);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <LogoMark tile size={40} />
            <div className="min-w-0">
              <p className="truncate text-body font-bold text-fg">{tenant.name}</p>
              <p className="truncate text-caption text-fg-soft">Proposta comercial · {quoteNumberLabel(quote.number)}</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8">
        <Card className="p-5 sm:p-6">
          <p className="label-eyebrow">Orçamento</p>
          <h1 className="mt-1 text-title font-bold text-fg tabular">{quoteNumberLabel(quote.number)}</h1>
          <p className="mt-2 max-w-xl text-body text-fg-soft">
            Olá, {firstName(customer.name)}! Esta é a proposta da {tenant.name} para o serviço que você pediu. Confira os
            itens e, se estiver tudo certo, aprove por aqui mesmo.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <QuoteStatusBadge status={status} />
            <span className="inline-flex items-center gap-1.5 text-caption text-fg-soft">
              <CalendarClock className="size-3.5" aria-hidden="true" strokeWidth={1.8} />
              Válido até <span className="font-semibold text-fg tabular">{formatDate(quote.validUntil)}</span>
            </span>
          </div>
          {expired ? (
            <p className="mt-4 flex items-start gap-2 rounded-field border border-warning/40 bg-tone-warning px-3 py-2.5 text-caption text-warning">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" strokeWidth={1.8} />
              Este orçamento venceu em {formatDate(quote.validUntil)} e não aceita mais aprovação. Fale com a empresa para
              receber uma proposta atualizada.
            </p>
          ) : null}
          {status === "aprovado" ? (
            <p className="mt-4 flex items-start gap-2 rounded-field border border-success/30 bg-tone-success px-3 py-2.5 text-caption text-success">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Orçamento aprovado em {formatDate(quote.approvedAt ?? quote.updatedAt)}. A ordem de serviço já foi aberta pela
              empresa.
            </p>
          ) : null}
          {status === "recusado" ? (
            <p className="mt-4 rounded-field border border-border bg-surface-sunken px-3 py-2.5 text-caption text-fg-soft">
              Este orçamento foi recusado. Se quiser retomar a conversa, fale com a empresa pelo WhatsApp.
            </p>
          ) : null}
          {status === "rascunho" ? (
            <p className="mt-4 rounded-field border border-border bg-surface-sunken px-3 py-2.5 text-caption text-fg-soft">
              Esta proposta ainda está em preparo pela empresa. Os valores abaixo já estão registrados, mas a aprovação
              será liberada no envio final.
            </p>
          ) : null}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-subtitle font-semibold text-fg">Itens da proposta</h2>
          <ul className="mt-3 flex flex-col divide-y divide-border">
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

          <dl className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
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

          {quote.notes ? (
            <div className="mt-4 rounded-field border border-border bg-surface-sunken p-3">
              <p className="label-eyebrow">Observações</p>
              <p className="mt-1 whitespace-pre-line text-body text-fg-soft">{quote.notes}</p>
            </div>
          ) : null}

          {quote.travel && quote.travel.totalCents > 0 ? (
            <div className="mt-4 flex items-start gap-2 rounded-field bg-accent-soft px-3 py-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={1.8} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-caption font-semibold text-fg">Deslocamento incluído</p>
                <p className="text-caption text-fg-soft">
                  {quote.travel.originLabel || "Base da empresa"} → {quote.travel.destinationLabel || "local do atendimento"} ·{" "}
                  {formatQuantidade(quote.travel.billableKm)} km
                </p>
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-subtitle font-semibold text-fg">Aprovação</h2>
          <div className="mt-3">
            {status === "aprovado" ? (
              <p className="rounded-field border border-success/30 bg-tone-success px-3 py-2.5 text-caption text-success">
                Nada a fazer: este orçamento já está aprovado.
              </p>
            ) : status === "recusado" ? (
              <div className="flex flex-col gap-3">
                <p className="rounded-field border border-border bg-surface-sunken px-3 py-2.5 text-caption text-fg-soft">
                  Este orçamento consta como recusado. Se foi engano, fale com a empresa para reabrir a proposta.
                </p>
                {waHref ? <ContactButton href={waHref} label="Falar com a empresa" /> : null}
              </div>
            ) : expired ? (
              <div className="flex flex-col gap-3">
                <p className="rounded-field border border-warning/40 bg-tone-warning px-3 py-2.5 text-caption text-warning">
                  Para aprovar, é preciso uma proposta com validade atualizada.
                </p>
                {waHref ? <ContactButton href={waHref} label="Pedir orçamento atualizado" /> : null}
              </div>
            ) : status === "enviado" ? (
              <ApprovalForm
                token={token}
                totalCents={quote.totalCents}
                validUntil={quote.validUntil}
                companyName={tenant.name}
                companyWhatsApp={waHref}
              />
            ) : (
              <p className="rounded-field border border-border bg-surface-sunken px-3 py-2.5 text-caption text-fg-soft">
                A empresa ainda não liberou este orçamento para aprovação. Em caso de dúvida, fale com ela.
              </p>
            )}
          </div>
        </Card>

        <p className="flex items-start gap-2 rounded-field border border-border bg-surface px-3 py-2.5 text-caption text-fg-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" strokeWidth={1.8} />
          Este link é pessoal e mostra apenas o seu orçamento. Não o compartilhe. Dados usados apenas para executar o
          serviço, conforme a LGPD.
        </p>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-caption text-fg-muted sm:px-6">
          <p>
            {tenant.name} · {tenant.email}
          </p>
          <p>
            Proposta gerada com{" "}
            <Link href="/" className="rounded-xs font-semibold text-accent hover:underline">
              Lavô
            </Link>
            .
          </p>
        </div>
      </footer>
    </div>
  );
}

function ContactButton({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
    >
      <MessageCircle className="size-4" aria-hidden="true" />
      {label}
    </a>
  );
}

function SimpleHeader() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <LogoMark tile size={36} />
          <p className="text-body font-bold text-fg">Orçamento</p>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}

function SimpleFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-2xl px-4 py-4 text-caption text-fg-muted sm:px-6">
        Proposta gerada com{" "}
        <Link href="/" className="rounded-xs font-semibold text-accent hover:underline">
          Lavô
        </Link>
        .
      </div>
    </footer>
  );
}
