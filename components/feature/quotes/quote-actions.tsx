"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardCheck, Copy, FileDown, Link2, MessageCircle, Printer, Send } from "lucide-react";
import type { QuoteStatus } from "@/domain/entities";
import { whatsappMessage } from "@/domain/quote";
import { formatBRL } from "@/lib/format";
import { onlyDigits } from "@/lib/masks";
import { Button, IconButton } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { convertQuoteToOrderAction, sendQuoteAction } from "@/server/actions/quotes";

function whatsappNumber(raw: string) {
  const digits = onlyDigits(raw);
  if (digits.length < 10) return undefined;
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "true");
  field.className = "sr-only";
  document.body.appendChild(field);
  field.select();
  document.execCommand("copy");
  document.body.removeChild(field);
}

export interface QuoteActionsProps {
  quoteId: string;
  quoteNumber: number;
  status: QuoteStatus;
  publicUrl: string;
  customerName: string;
  customerPhone: string;
  totalCents: number;
  validUntil: string;
  workOrderId?: string;
  canSend: boolean;
  canConvert: boolean;
}

export function QuoteActions({
  quoteId,
  quoteNumber,
  status,
  publicUrl,
  customerName,
  customerPhone,
  totalCents,
  validUntil,
  workOrderId,
  canSend,
  canConvert,
}: QuoteActionsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  const [converting, setConverting] = useState(false);

  const waNumber = whatsappNumber(customerPhone);
  const whatsappHref = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(
        whatsappMessage({ customerName, number: quoteNumber, totalCents, validUntil, url: publicUrl }),
      )}`
    : undefined;

  const isDraft = status === "rascunho";

  async function handleSend() {
    setSending(true);
    try {
      const result = await sendQuoteAction(quoteId);
      if (result?.error) {
        toast({ title: "Não foi possível enviar", description: result.error, tone: "error" });
        return;
      }
      toast({
        title: "Orçamento enviado",
        description: "Status atualizado. Agora compartilhe o link com o cliente.",
      });
      router.refresh();
    } finally {
      setSending(false);
    }
  }

  async function handleConvert() {
    setConverting(true);
    try {
      const result = await convertQuoteToOrderAction(quoteId);
      if (result?.error) {
        toast({ title: "Não foi possível criar a OS", description: result.error, tone: "error" });
        return;
      }
      if (result?.orderId) {
        toast({ title: "Ordem de serviço criada", description: "Você será levado para a OS agora." });
        router.push(`/ordens/${result.orderId}`);
        router.refresh();
      }
    } finally {
      setConverting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:flex-1">
      {status === "aprovado" ? (
        workOrderId ? (
          <LinkButton href={`/ordens/${workOrderId}`} icon={<ClipboardCheck className="size-4" aria-hidden="true" />}>
            Abrir OS
          </LinkButton>
        ) : canConvert ? (
          <ConfirmDialog
            trigger={
              <Button icon={<ClipboardCheck className="size-4" aria-hidden="true" />}>Converter em OS</Button>
            }
            title="Converter em ordem de serviço?"
            description="A OS é criada como aprovada, com prazo de 7 dias e um item para cada linha do orçamento. A conversão consome 1 OS do plano mensal."
            confirmLabel="Criar OS"
            loading={converting}
            onConfirm={handleConvert}
          >
            <dl className="flex flex-col gap-2 rounded-field border border-border bg-surface-sunken p-3">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-body text-fg-soft">Cliente</dt>
                <dd className="text-body font-semibold text-fg">{customerName}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-body text-fg-soft">Total aprovado</dt>
                <dd className="text-body font-semibold text-fg tabular">{formatBRL(totalCents)}</dd>
              </div>
            </dl>
          </ConfirmDialog>
        ) : null
      ) : isDraft ? (
        canSend ? (
          <Button
            onClick={handleSend}
            loading={sending}
            icon={!sending ? <Send className="size-4" aria-hidden="true" /> : null}
          >
            Enviar ao cliente
          </Button>
        ) : null
      ) : null}

      {canSend && !isDraft && whatsappHref ? (
        <LinkButton
          variant={status === "enviado" ? "primary" : "secondary"}
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          icon={<MessageCircle className="size-4" aria-hidden="true" />}
          aria-label={`Enviar orçamento para ${customerName} pelo WhatsApp (abre em nova aba)`}
        >
          WhatsApp
        </LinkButton>
      ) : null}

      {canSend ? (
        <LinkButton
          variant="secondary"
          href={`/orcamentos/${quoteId}/pdf`}
          target="_blank"
          rel="noopener noreferrer"
          icon={<FileDown className="size-4" aria-hidden="true" />}
        >
          PDF
        </LinkButton>
      ) : null}
    </div>
  );
}

export function PublicLinkField({ url }: { url: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await copyText(url);
      setCopied(true);
      toast({ title: "Link copiado", description: "Cole no WhatsApp ou no e-mail do cliente." });
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast({
        title: "Não foi possível copiar",
        description: "Selecione o endereço abaixo e copie manualmente.",
        tone: "error",
      });
    }
  }

  return (
    <div>
      <div className="flex min-h-11 items-center gap-2 rounded-field border border-border bg-surface-sunken px-3">
        <Link2 className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-caption text-fg-soft">{url}</span>
        <IconButton
          label={copied ? "Link copiado" : "Copiar link de aprovação"}
          size="sm"
          variant="ghost"
          onClick={handleCopy}
        >
          {copied ? (
            <Check className="size-4 text-success" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
        </IconButton>
      </div>
      <p className="mt-1.5 text-caption text-fg-muted">
        Quem tem este link vê o orçamento e pode aprovar. Não publique nem compartilhe em grupos.
      </p>
    </div>
  );
}

export function PrintQuoteButton() {
  return (
    <Button onClick={() => window.print()} icon={<Printer className="size-4" aria-hidden="true" />}>
      Imprimir / salvar PDF
    </Button>
  );
}
