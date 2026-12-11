"use client";

import { useEffect, useMemo, useState } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, MessageCircle, XCircle } from "lucide-react";
import { formatBRL, formatDate } from "@/lib/format";
import { workOrderNumberLabel } from "@/domain/quote";
import { Button } from "@/components/ui/button";
import { Textarea, TextField } from "@/components/ui/field";
import { approveQuoteByTokenAction, rejectQuoteByTokenAction, type PublicQuoteState } from "@/server/actions/quotes";

export interface ApprovalFormProps {
  token: string;
  totalCents: number;
  validUntil: string;
  companyName: string;
  companyWhatsApp?: string;
}

type Mode = "idle" | "approve" | "reject";

export function ApprovalForm({ token, totalCents, validUntil, companyName, companyWhatsApp }: ApprovalFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("idle");

  const approve = useMemo(() => approveQuoteByTokenAction.bind(null, token), [token]);
  const reject = useMemo(() => rejectQuoteByTokenAction.bind(null, token), [token]);

  const [approveState, approveAction, approving] = useActionState<PublicQuoteState, FormData>(approve, {});
  const [rejectState, rejectAction, rejecting] = useActionState<PublicQuoteState, FormData>(reject, {});

  useEffect(() => {
    if (approveState.success || rejectState.success) {
      router.refresh();
    }
  }, [approveState.success, rejectState.success, router]);

  const error = approveState.error ?? rejectState.error;
  const pending = approving || rejecting;

  if (approveState.success) {
    return (
      <div role="status" className="rounded-card border border-success/30 bg-tone-success p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-subtitle font-semibold text-fg">Orçamento aprovado. Obrigado!</h3>
            <p className="mt-1 text-body text-fg-soft">
              {approveState.workOrderNumber
                ? `Sua ordem de serviço é a ${workOrderNumberLabel(approveState.workOrderNumber)}. A ${companyName} já foi avisada e vai combinar a execução com você.`
                : `A ${companyName} já foi avisada e vai abrir a ordem de serviço para combinar a execução com você.`}
            </p>
            <p className="mt-2 text-caption text-fg-muted">Guarde este link: ele continua válido para consulta.</p>
          </div>
        </div>
      </div>
    );
  }

  if (rejectState.success) {
    return (
      <div role="status" className="rounded-card border border-border bg-surface-sunken p-5">
        <div className="flex items-start gap-3">
          <XCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-subtitle font-semibold text-fg">Orçamento recusado</h3>
            <p className="mt-1 text-body text-fg-soft">
              Obrigado pelo retorno. A {companyName} foi avisada e pode entrar em contato para ajustar a proposta.
            </p>
            {companyWhatsApp ? (
              <a
                href={companyWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                Falar com a empresa
              </a>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {error ? (
        <p role="alert" className="mb-3 rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          {error}
        </p>
      ) : null}

      {mode === "idle" ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              onClick={() => setMode("approve")}
              icon={<Check className="size-4" aria-hidden="true" />}
              className="flex-1"
            >
              Aprovar orçamento
            </Button>
            <Button variant="secondary" className="flex-1" onClick={() => setMode("reject")}>
              Não aprovar
            </Button>
          </div>
          <p className="mt-2 text-caption text-fg-muted">
            Ao aprovar, você autoriza a {companyName} a executar os serviços descritos nesta proposta. Nada é cobrado
            neste momento.
          </p>
        </>
      ) : null}

      {mode === "approve" ? (
        <div className="rounded-card border border-border bg-surface-sunken p-4">
          <h3 className="text-subtitle font-semibold text-fg">Confirmar aprovação</h3>
          <p className="mt-1 text-body text-fg-soft">
            Você aprova o orçamento de <strong className="font-semibold text-fg">{formatBRL(totalCents)}</strong>, válido
            até {formatDate(validUntil)}? A aprovação abre uma ordem de serviço.
          </p>
          <form action={approveAction} className="mt-3 flex flex-col gap-3">
            <TextField
              label="Seu nome"
              name="name"
              optional
              autoComplete="name"
              hint="Ajuda a empresa a identificar quem aprovou."
              placeholder="Como você se chama"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" loading={pending} icon={!pending ? <Check className="size-4" aria-hidden="true" /> : null}>
                Confirmar aprovação
              </Button>
              <Button type="button" variant="text" onClick={() => setMode("idle")} disabled={pending}>
                Voltar
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {mode === "reject" ? (
        <div className="rounded-card border border-border bg-surface-sunken p-4">
          <h3 className="text-subtitle font-semibold text-fg">Não aprovar este orçamento</h3>
          <p className="mt-1 text-body text-fg-soft">
            O orçamento será marcado como recusado. Se quiser, conte o motivo — a {companyName} pode ajustar a proposta.
          </p>
          <form action={rejectAction} className="mt-3 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reject-reason" className="text-subtitle font-semibold text-fg">
                Motivo <span className="text-caption font-normal text-fg-muted">(opcional)</span>
              </label>
              <Textarea
                id="reject-reason"
                name="reason"
                rows={3}
                placeholder="Ex.: valor acima do esperado, serviço adiado…"
                aria-describedby="reject-reason-hint"
              />
              <p id="reject-reason-hint" className="text-caption text-fg-muted">
                O motivo fica registrado para a empresa.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" variant="destructive" loading={pending}>
                Confirmar recusa
              </Button>
              <Button type="button" variant="text" onClick={() => setMode("idle")} disabled={pending}>
                Voltar
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
