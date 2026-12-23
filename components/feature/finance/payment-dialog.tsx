"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { CurrencyField, Select, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { createPaymentAction, type PaymentActionState } from "@/server/actions/finance";
import { dateKey, formatBRL } from "@/lib/format";
import { messages } from "@/messages/pt-BR";
import { workOrderNumberLabel } from "@/domain/quote";

/** Espelha `PaymentOrderOption` de `server/data/queries` sem importar o módulo server-only. */
export interface PaymentOrderOption {
  id: string;
  number: number;
  customerName: string;
  totalCents: number;
  paidCents: number;
  pendingCents: number;
  balanceCents: number;
  delivered: boolean;
}

export function PaymentDialog({
  orders,
  fixedOrderId,
  trigger,
}: {
  orders: PaymentOrderOption[];
  /** Quando informado, a OS é fixada (detalhe da ordem). */
  fixedOrderId?: string;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [orderId, setOrderId] = useState(fixedOrderId ?? orders[0]?.id ?? "");
  const selected = useMemo(() => orders.find((order) => order.id === orderId), [orders, orderId]);
  const [amountCents, setAmountCents] = useState(selected?.balanceCents ?? 0);
  const [state, formAction, pending] = useActionState<PaymentActionState, FormData>(
    createPaymentAction,
    {},
  );
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      toast({
        title: "Conta lançada",
        description: "O valor já aparece no financeiro e no detalhe da OS.",
      });
      setOpen(false);
      router.refresh();
    } else if (state.error) {
      toast({ title: "Não foi possível lançar", description: state.error, tone: "error" });
    }
  }, [state, router, toast]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    const current = orders.find((order) => order.id === orderId) ?? orders[0];
    setOrderId(current?.id ?? "");
    setAmountCents(current?.balanceCents ?? 0);
  }

  const fieldErrors = state.fieldErrors ?? {};
  const fixedOrder = fixedOrderId ? orders.find((order) => order.id === fixedOrderId) : undefined;
  const orderError = fieldErrors.workOrderId?.[0];
  const methodError = fieldErrors.method?.[0];

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      trigger={
        trigger ?? (
          <Button icon={<Plus className="size-4" aria-hidden="true" />}>Lançar conta</Button>
        )
      }
      title="Lançar conta a receber"
      description="Vincule o valor a uma ordem de serviço. A conta nasce em aberto e pode ser recebida depois."
    >
      <form action={formAction} className="flex flex-col gap-4">
        {fixedOrderId ? (
          <>
            <input type="hidden" name="workOrderId" value={fixedOrderId} />
            <div className="rounded-field border border-border bg-surface-sunken px-3 py-2.5">
              <p className="text-caption text-fg-muted">Ordem de serviço</p>
              <p className="text-body font-semibold text-fg">
                {fixedOrder
                  ? `${workOrderNumberLabel(fixedOrder.number)} · ${fixedOrder.customerName}`
                  : workOrderNumberLabel(0)}
              </p>
            </div>
          </>
        ) : (
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Ordem de serviço</span>
            <Select
              name="workOrderId"
              required
              value={orderId}
              invalid={Boolean(orderError)}
              onChange={(event) => {
                const next = orders.find((order) => order.id === event.target.value);
                setOrderId(event.target.value);
                setAmountCents(next?.balanceCents ?? 0);
              }}
            >
              <option value="">Selecione uma OS</option>
              {orders.map((order) => (
                <option key={order.id} value={order.id}>
                  {workOrderNumberLabel(order.number)} · {order.customerName} · saldo{" "}
                  {formatBRL(order.balanceCents)}
                </option>
              ))}
            </Select>
            {orderError ? (
              <p className="text-caption font-medium text-danger" role="alert">
                {orderError}
              </p>
            ) : null}
          </label>
        )}

        {selected ? (
          <p className="flex items-start gap-2 rounded-field border border-accent/30 bg-accent-soft px-3 py-2 text-caption text-fg-soft">
            <Receipt className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Total {formatBRL(selected.totalCents)} · recebido {formatBRL(selected.paidCents)}
              {selected.pendingCents > 0 ? ` · em aberto ${formatBRL(selected.pendingCents)}` : ""}
              {" · "}
              <strong className="text-fg">disponível {formatBRL(selected.balanceCents)}</strong>.
            </span>
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <CurrencyField
            label="Valor"
            name="amountCents"
            required
            valueCents={amountCents}
            onValueChange={setAmountCents}
            error={fieldErrors.amountCents?.[0]}
            hint="Valor da conta a receber."
          />
          <TextField
            label="Vencimento"
            name="dueDate"
            type="date"
            required
            defaultValue={dateKey(new Date())}
            error={fieldErrors.dueDate?.[0]}
          />
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-subtitle font-semibold text-fg">Forma de pagamento</span>
          <Select name="method" defaultValue="pix" required invalid={Boolean(methodError)}>
            {(Object.keys(messages.paymentMethod) as Array<keyof typeof messages.paymentMethod>).map(
              (method) => (
                <option key={method} value={method}>
                  {messages.paymentMethod[method]}
                </option>
              ),
            )}
          </Select>
          {methodError ? (
            <p className="text-caption font-medium text-danger" role="alert">
              {methodError}
            </p>
          ) : null}
        </label>

        <p className="rounded-field border border-border bg-surface-sunken px-3 py-2 text-caption text-fg-soft">
          A conta entra como pendente. Para dar baixa, use “Marcar como pago” na OS ou no financeiro.
        </p>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="text" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} disabled={!orderId || amountCents <= 0}>
            Lançar conta
          </Button>
        </div>
      </form>
    </Modal>
  );
}
