"use client";

import { useRouter } from "next/navigation";
import { MapPin, Phone, Truck } from "lucide-react";
import type { Address } from "@/domain/entities";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { setOrderStatusAction } from "@/server/actions/orders";
import { workOrderNumberLabel } from "@/domain/quote";
import type { WorkOrderDisplayStatus } from "@/domain/work-order/status";
import { formatBRL, formatTime } from "@/lib/format";
import { formatPhoneBR, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/cn";

const PAYMENT_LABEL = { pago: "Pago", parcial: "Parcial", pendente: "A cobrar" } as const;
const PAYMENT_TONE = { pago: "success", parcial: "warning", pendente: "danger" } as const;

export interface DeliveryCardData {
  id: string;
  workOrderId: string;
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  startsAt: string;
  scheduled: boolean;
  address?: Address;
  displayStatus: WorkOrderDisplayStatus;
  paymentState: "pago" | "parcial" | "pendente";
  totalCents: number;
  assigneeId?: string;
  assigneeName?: string;
  notes?: string;
  conflict?: boolean;
}

function mapsHref(address: Address) {
  const query = [
    address.street,
    address.number,
    address.district,
    address.city,
    address.state,
    address.cep,
  ]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

export function DeliveryCard({
  delivery,
  canRegister,
}: {
  delivery: DeliveryCardData;
  canRegister: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const phoneDigits = onlyDigits(delivery.customerPhone);
  const numberLabel = workOrderNumberLabel(delivery.orderNumber);
  const number = String(delivery.orderNumber).padStart(4, "0");
  const paymentOpen = delivery.paymentState !== "pago";

  async function register() {
    const result = await setOrderStatusAction(delivery.workOrderId, "entregue");
    if (result?.error) {
      toast({ title: "Não foi possível registrar", description: result.error, tone: "error" });
      return;
    }
    toast({
      title: "Entrega registrada",
      description: `${delivery.customerName} · ${numberLabel}`,
    });
    router.refresh();
  }

  return (
    <article className="card-surface flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-caption font-semibold text-fg-soft">
            {delivery.scheduled ? (
              <span className="tabular">{formatTime(delivery.startsAt)}</span>
            ) : (
              "Sem horário definido"
            )}
          </p>
          <h3 className="mt-0.5 truncate text-body font-semibold text-fg">{delivery.customerName}</h3>
          <LinkButton
            href={`/ordens/${delivery.workOrderId}`}
            variant="text"
            size="sm"
            className="-ml-3 mt-0.5 text-caption"
          >
            {numberLabel}
          </LinkButton>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusBadge status={delivery.displayStatus} />
          <Badge tone={PAYMENT_TONE[delivery.paymentState]} dot>
            {PAYMENT_LABEL[delivery.paymentState]}
          </Badge>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 text-caption">
        <a
          href={phoneDigits ? `tel:+${phoneDigits}` : undefined}
          className={cn(
            "flex min-h-11 items-center gap-1.5 rounded-field text-fg-soft",
            phoneDigits && "hover:text-accent",
          )}
        >
          <Phone className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular">{formatPhoneBR(delivery.customerPhone)}</span>
        </a>
        <p className="flex items-start gap-1.5 text-fg-soft">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {delivery.address
            ? `${delivery.address.street}, ${delivery.address.number}${
                delivery.address.complement ? ` — ${delivery.address.complement}` : ""
              } · ${delivery.address.district}, ${delivery.address.city}`
            : "Endereço não informado"}
        </p>
        {delivery.notes ? <p className="text-fg-muted">{delivery.notes}</p> : null}
      </div>

      <div className="mt-auto flex items-end justify-between gap-2 border-t border-border pt-3">
        <div className="min-w-0">
          <p className="text-caption text-fg-muted">
            {delivery.assigneeName ? `Responsável: ${delivery.assigneeName}` : "Sem responsável"}
          </p>
          <p className="text-body font-semibold text-fg tabular">{formatBRL(delivery.totalCents)}</p>
          {paymentOpen ? (
            <p className="text-caption font-semibold text-danger">Cobrar na entrega</p>
          ) : (
            <p className="text-caption text-success">Pagamento quitado</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {delivery.address ? (
          <LinkButton
            href={mapsHref(delivery.address)}
            target="_blank"
            rel="noopener noreferrer"
            variant="secondary"
            size="sm"
            icon={<MapPin className="size-4" aria-hidden="true" />}
          >
            Abrir rota
          </LinkButton>
        ) : (
          <Button variant="secondary" size="sm" disabled>
            Sem endereço
          </Button>
        )}

        {canRegister ? (
          <ConfirmDialog
            trigger={
              <Button size="sm" icon={<Truck className="size-4" aria-hidden="true" />}>
                Registrar entrega
              </Button>
            }
            title={`Registrar entrega da OS-${number}?`}
            description={`Confirma que as peças de ${delivery.customerName} foram entregues?${
              paymentOpen ? " Ainda há valor em aberto — combine o pagamento." : ""
            }`}
            confirmLabel="Confirmar entrega"
            onConfirm={register}
          />
        ) : null}
      </div>
    </article>
  );
}
