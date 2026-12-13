import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Hammer,
  ImageIcon,
  Info,
  Layers,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Pencil,
  Plus,
  QrCode,
  Receipt,
  Sofa,
  Truck,
  Users,
  Wind,
} from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getStock, getWorkOrderDetail } from "@/server/data/queries";
import {
  STAGE_CONFIG,
  STAGE_INDEX,
  canCancel,
  lineForServices,
  nextStageForItem,
  productionProgress,
  stageSequenceFor,
  type WorkOrderStage,
} from "@/domain/work-order/status";
import type { Address, PaymentMethod, PaymentStatus, ServiceCategory } from "@/domain/entities";
import { quoteNumberLabel, workOrderNumberLabel } from "@/domain/quote";
import { SERVICE_CATEGORY_LABEL } from "@/domain/services";
import { Badge, QuoteStatusBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import {
  OrderHeaderActions,
  OrderNotesEditor,
  OrderPrimaryAction,
} from "@/components/feature/orders/order-actions";
import { StageAdvanceButton } from "@/components/feature/orders/stage-advance-button";
import { CancelOrderDialog } from "@/components/feature/orders/cancel-order-dialog";
import { PhotoUpload } from "@/components/feature/orders/photo-upload";
import { AcChecklist } from "@/components/feature/orders/ac-checklist";
import { PaymentDialog } from "@/components/feature/finance/payment-dialog";
import { MarkPaidButton } from "@/components/feature/finance/mark-paid-button";
import { dateKey, formatBRL, formatDate, formatDateTime, formatTime } from "@/lib/format";
import { formatPhoneBR, formatQuantidade, onlyDigits } from "@/lib/masks";
import { messages } from "@/messages/pt-BR";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Ordem de serviço" };

const SERVICE_LABEL = SERVICE_CATEGORY_LABEL;

const PAYMENT_TONE = { pago: "success", pendente: "warning", estornado: "neutral" } as const;
const PAYMENT_LABEL = { pago: "Pago", pendente: "Pendente", estornado: "Estornado" } as const;const APPOINTMENT_LABEL = { coleta: "Coleta", servico: "Serviço", entrega: "Entrega", manutencao: "Manutenção preventiva" } as const;
const APPOINTMENT_ICON = { coleta: Package, servico: Sofa, entrega: Truck, manutencao: Wind } as const;

const AUDIT_LABEL: Record<string, string> = {
  "work_order.created": "OS criada",
  "work_order.updated": "OS atualizada",
  "work_order.transition": "Status alterado",
  "work_order.canceled": "OS cancelada",
  "work_order.delivered": "Entrega registrada",
  "work_order.item_stage": "Etapa de peça avançada",
  "photo.uploaded": "Foto adicionada",
  "payment.created": "Pagamento lançado",
  "payment.paid": "Pagamento recebido",
  "appointment.rescheduled": "Compromisso reagendado",
};

type TrailState = "done" | "current" | "pending";interface TrailStep {
  label: string;
  at?: string;
  state: TrailState;
  hint?: string;
}

function TrailStepper({ steps, label }: { steps: TrailStep[]; label: string }) {
  const dense = steps.length <= 4;
  return (
    <>
      <div
        className={cn(dense ? "overflow-visible" : "hidden overflow-x-auto pb-1 sm:block")}
        tabIndex={dense ? undefined : 0}
        role="group"
        aria-label={label}
      >
        <ol className={cn("flex items-start gap-0", dense ? "" : "min-w-[560px]")}>
          {steps.map((step, index) => {
            const prevDone = index > 0 && steps[index - 1]!.state === "done";
            const thisDone = step.state === "done";
            return (
              <li key={`${step.label}-${index}`} className="flex min-w-0 flex-1 flex-col items-center text-center">
                <div className="flex w-full items-center">
                  <span
                    className={cn("h-0.5 flex-1", index === 0 ? "opacity-0" : prevDone ? "bg-accent" : "bg-border")}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-pill border-2 sm:size-9",
                      thisDone
                        ? "border-accent bg-accent text-on-primary"
                        : step.state === "current"
                          ? "border-accent bg-surface"
                          : "border-border-strong bg-surface",
                    )}
                  >
                    {thisDone ? (
                      <Check className="size-4" strokeWidth={3} aria-hidden="true" />
                    ) : step.state === "current" ? (
                      <span className="size-3 rounded-pill bg-accent" aria-hidden="true" />
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "h-0.5 flex-1",
                      index === steps.length - 1 ? "opacity-0" : thisDone ? "bg-accent" : "bg-border",
                    )}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className={cn(
                    "mt-2 px-0.5 text-caption leading-tight sm:text-body",
                    step.state === "current" ? "font-bold text-fg" : thisDone ? "font-semibold text-fg-soft" : "text-fg-muted",
                  )}
                >
                  {step.label}
                  <span className="sr-only"> — {step.state === "done" ? "concluída" : step.state === "current" ? "etapa atual" : "pendente"}</span>
                </p>
                {step.at ? <p className="text-caption text-fg-muted tabular">{formatDate(step.at)}</p> : null}
                {step.state === "current" ? (
                  <span className="mt-1 rounded-pill bg-accent-soft px-2 py-0.5 text-caption font-semibold text-accent">
                    {step.hint ?? "Em andamento"}
                  </span>
                ) : step.hint ? (
                  <span className="mt-1 text-caption text-fg-muted">{step.hint}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>

      {!dense ? (
        <ol className="flex flex-col gap-1 sm:hidden" aria-label={label}>
          {steps.map((step, index) => (
            <li
              key={`m-${step.label}-${index}`}
              className={cn(
                "flex items-start gap-3 rounded-field px-2 py-1.5",
                step.state === "current" && "bg-accent-soft",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-pill border-2",
                  step.state === "done"
                    ? "border-accent bg-accent text-on-primary"
                    : step.state === "current"
                      ? "border-accent bg-surface"
                      : "border-border-strong bg-surface",
                )}
                aria-hidden="true"
              >
                {step.state === "done" ? (
                  <Check className="size-3.5" strokeWidth={3} />
                ) : step.state === "current" ? (
                  <span className="size-2.5 rounded-pill bg-accent" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-body",
                    step.state === "current" ? "font-semibold text-fg" : "text-fg-soft",
                  )}
                >
                  {step.label}
                  <span className="sr-only"> — {step.state === "done" ? "concluída" : step.state === "current" ? "etapa atual" : "pendente"}</span>
                </span>
                <span className="block text-caption text-fg-muted tabular">
                  {step.state === "current" ? step.hint ?? "Em andamento" : step.at ? formatDate(step.at) : "Pendente"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

function ChecklistRow({
  state,
  label,
  detail,
  action,
}: {
  state: TrailState;
  label: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-field px-2 py-2",
        state === "current" && "bg-accent-soft",
      )}
    >
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-pill border-2",
          state === "done"
            ? "border-accent bg-accent text-on-primary"
            : state === "current"
              ? "border-accent bg-surface"
              : "border-border-strong bg-surface",
        )}
        aria-hidden="true"
      >
        {state === "done" ? (
          <Check className="size-3.5" strokeWidth={3} />
        ) : state === "current" ? (
          <span className="size-2 rounded-pill bg-accent" />
        ) : null}
      </span>
      <span className={cn("min-w-0 flex-1 text-body", state === "current" ? "font-semibold text-fg" : "text-fg-soft")}>
        {label}
        {detail ? <span className="block text-caption text-fg-muted">{detail}</span> : null}
        <span className="sr-only"> — {state === "done" ? "concluído" : state === "current" ? "em andamento" : "pendente"}</span>
      </span>
      {action ? <span className="w-full shrink-0 sm:ml-auto sm:w-auto">{action}</span> : null}
    </li>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getWorkOrderDetail(user.tenantId, id);

  if (!detail) notFound();

  const { order, customer, quote, photos, payments, appointments, assignee, equipment, audit, display } = detail;
  const stock = await getStock(user.tenantId);
  const movements = stock.movements.filter((movement) => movement.workOrderId === order.id);
  const stockUnit = new Map(stock.items.map((item) => [item.id, item.unit]));

  const canTransition =
    can(user.role, "orders:transition") && (user.role !== "technician" || order.assigneeId === user.id);
  const canWrite = can(user.role, "orders:write");
  const canCancelOrder = can(user.role, "orders:cancel");
  const canManageSchedule = can(user.role, "schedule:write");
  const canFinance = can(user.role, "finance:write");

  const numberLabel = workOrderNumberLabel(order.number);
  const isReforma = order.items.some((item) => item.services.includes("reforma"));
  const isClimatizacao = order.items.some(
    (item) => lineForServices(item.services, item.line) === "climatizacao",
  );
  const piecesLabel = order.items.map((item) => item.piece).join(" · ");
  const services = [...new Set(order.items.flatMap((item) => item.services))];
  const progress = productionProgress(order.items);
  const address = order.address ?? customer.address;
  const phoneDigits = onlyDigits(customer.phone);

  const paidCents = payments
    .filter((payment) => payment.status === "pago")
    .reduce((sum, payment) => sum + payment.amountCents, 0);
  const pendingCents = payments
    .filter((payment) => payment.status === "pendente")
    .reduce((sum, payment) => sum + payment.amountCents, 0);
  const balanceCents = Math.max(0, order.totalCents - paidCents);
  const availableCents = Math.max(0, order.totalCents - paidCents - pendingCents);
  const method = payments[0]?.method;
  const methodStatus = payments[0]?.status;

  const scheduledService = appointments.find((appointment) => appointment.type === "servico");
  const scheduledWindow = scheduledService
    ? `${formatTime(scheduledService.startsAt)} – ${formatTime(scheduledService.endsAt)}`
    : order.scheduledAt
      ? formatTime(order.scheduledAt)
      : null;

  const mapsHref = address
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        [address.street, address.number, address.district, address.city, address.state].filter(Boolean).join(", "),
      )}`
    : null;
  const whatsappHref = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
    `Olá, ${customer.name.split(" ")[0]}! Sobre a ${numberLabel} da Lavô: `,
  )}`;

  const stageDate = new Map<WorkOrderStage, string>();
  for (const item of order.items) {
    for (const entry of item.stageHistory) {
      if (!stageDate.has(entry.stage)) stageDate.set(entry.stage, entry.at);
    }
  }

  const delivered = order.status === "entregue";
  const minStageIndex = Math.min(...order.items.map((item) => STAGE_INDEX[item.stage]));

  let trailSteps: TrailStep[] = [];
  if (isClimatizacao) {
    const currentIndex = delivered
      ? 4
      : order.status === "pronta"
        ? 4
        : order.status === "em_manutencao"
          ? stageDate.get("teste")
            ? 3
            : 2
          : order.status === "aprovada"
            ? 1
            : 0;
    const base = [
      { label: "Confirmado", at: stageDate.get("recebido") },
      { label: "A caminho", at: scheduledService?.startsAt },
      { label: "Em execução", at: stageDate.get("diagnostico") ?? stageDate.get("execucao") },
      { label: "Teste e liberação", at: stageDate.get("teste") },
      { label: "Finalizado", at: delivered ? order.deliveredAt : stageDate.get("entrega") },
    ];
    trailSteps = base.map((step, index) => {
      if (delivered) return { ...step, state: "done" } satisfies TrailStep;
      const state: TrailState = index < currentIndex ? "done" : index === currentIndex ? "current" : "pending";
      return { ...step, state } satisfies TrailStep;
    });
  } else if (isReforma) {
    const currentByStage = [0, 1, 2, 4, 5];
    const currentIndex = delivered ? 7 : order.status === "pronta" ? 6 : (currentByStage[minStageIndex] ?? 0);
    const base = [
      { label: "Recebido", at: stageDate.get("recebido") },
      { label: "Desmontagem", at: stageDate.get("higienizacao") },
      { label: "Espuma e percinas", at: stageDate.get("reforma") },
      { label: "Costura", at: undefined },
      { label: "Montagem", at: stageDate.get("secagem") },
      { label: "Conferência", at: stageDate.get("entrega") },
      { label: "Entregue", at: order.deliveredAt },
    ];
    trailSteps = base.map((step, index) => {
      let state: TrailState = index < currentIndex ? "done" : index === currentIndex ? "current" : "pending";
      if (order.status === "pronta" && index > 5) state = index === 6 ? "pending" : state;
      if (order.status === "pronta" && index === 6) {
        return { ...step, state: "pending", hint: "Aguardando entrega" } satisfies TrailStep;
      }
      if (order.status === "entregue") state = "done";
      return { ...step, state } satisfies TrailStep;
    });
  } else {
    const currentIndex =
      order.status === "aprovada"
        ? 1
        : order.status === "em_lavagem" || order.status === "em_reforma"
          ? 2
          : order.status === "pronta" || order.status === "entregue"
            ? 3
            : 0;
    const base = [
      { label: "Confirmado", at: stageDate.get("recebido") },
      { label: "A caminho", at: scheduledService?.startsAt },
      { label: "Em serviço", at: stageDate.get("higienizacao") ?? stageDate.get("reforma") },
      { label: "Finalizado", at: order.deliveredAt ?? stageDate.get("entrega") },
    ];
    trailSteps = base.map((step, index) => {
      if (order.status === "entregue") return { ...step, state: "done" } satisfies TrailStep;
      const state: TrailState = index < currentIndex ? "done" : index === currentIndex ? "current" : "pending";
      return { ...step, state } satisfies TrailStep;
    });
  }

  const realPhotos = photos.filter((photo) => !photo.key.startsWith("seed/"));
  const realBefore = realPhotos.find((photo) => photo.kind === "antes");
  const realAfter = realPhotos.find((photo) => photo.kind === "depois");
  const demoBefore = isClimatizacao ? "/landing/header-sujo.jpg" : isReforma ? "/demo/reforma-antes.jpg" : "/demo/antes-sofa.jpg";
  const demoAfter = isClimatizacao ? "/landing/header-limpo.jpg" : isReforma ? "/demo/reforma-depois.jpg" : "/demo/depois-sofa.jpg";

  const timeline = [
    ...order.items.flatMap((item) =>
      item.stageHistory.map((entry) => ({
        at: entry.at,
        label: `${STAGE_CONFIG[entry.stage].label} — ${item.piece}`,
        actor: undefined as string | undefined,
      })),
    ),
    ...appointments.map((appointment) => ({
      at: appointment.startsAt,
      label: `${APPOINTMENT_LABEL[appointment.type]} agendado${appointment.notes ? ` — ${appointment.notes}` : ""}`,
      actor: undefined as string | undefined,
    })),
    ...audit.map((entry) => ({
      at: entry.createdAt,
      label: AUDIT_LABEL[entry.action] ?? entry.action,
      actor: entry.actorName,
    })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .filter((entry, index, list) => list.findIndex((other) => other.at === entry.at && other.label === entry.label) === index)
    .slice(-8);

  const assigneePhoto = assignee
    ? ["Rafael", "Bruno", "Diego"].includes(assignee.name.split(" ")[0] ?? "")
      ? `/demo/tecnico-${(assignee.name.split(" ")[0] ?? "").toLowerCase()}.jpg`
      : null
    : null;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <Link
            href="/ordens"
            aria-label="Voltar para ordens de serviço"
            className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg print:hidden"
          >
            <ArrowLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-title font-extrabold text-fg">Ordem de serviço #{order.number}</h1>
              {isClimatizacao ? <span className="text-title font-extrabold text-fg-soft">· Climatização</span> : isReforma ? <span className="text-title font-extrabold text-fg-soft">· Reforma</span> : null}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone="accent" dot={false}>
                {isClimatizacao ? <Wind className="size-3" aria-hidden="true" /> : <Sofa className="size-3" aria-hidden="true" />}
                {isClimatizacao ? "Ar-condicionado" : "Estofado"}
              </Badge>
              <Badge tone="neutral" dot={false}>
                {isClimatizacao ? "Manutenção" : isReforma ? "Reforma (estofaria)" : "Higienização"}
              </Badge>
            </div>
          </div>
          <div className="hidden shrink-0 xl:block">
            <OrderHeaderActions
              orderId={order.id}
              orderNumber={order.number}
              status={order.status}
              customerId={customer.id}
              quoteId={quote?.id}
              canTransition={canTransition}
            />
          </div>
        </div>
        <div className="xl:hidden">
          <OrderHeaderActions
            orderId={order.id}
            orderNumber={order.number}
            status={order.status}
            customerId={customer.id}
            quoteId={quote?.id}
            canTransition={canTransition}
          />
        </div>
      </header>

      {display === "atrasada" ? (
        <div role="alert" className="flex items-start gap-3 rounded-card border border-danger/40 bg-tone-danger px-4 py-3 text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-body font-semibold">Prazo vencido</p>
            <p className="text-caption">
              O prazo era {formatDate(order.deadline)} e a produção ainda não foi concluída. Combine a nova data com o
              cliente e atualize a agenda.
            </p>
          </div>
        </div>
      ) : null}

      {order.status === "cancelada" ? (
        <div role="status" className="flex items-start gap-3 rounded-card border border-border bg-surface-sunken px-4 py-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-fg-soft" aria-hidden="true" />
          <div>
            <p className="text-body font-semibold text-fg">OS cancelada</p>
            <p className="text-caption text-fg-soft">
              {order.canceledAt ? `Cancelada em ${formatDateTime(order.canceledAt)}. ` : ""}
              {order.cancelReason ? `Motivo: ${order.cancelReason}` : "Motivo não registrado."}
            </p>
          </div>
        </div>
      ) : null}

      <section aria-label="Informações da ordem" className="card-surface grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 xl:grid-cols-5 xl:gap-0 xl:divide-x xl:divide-border">
        <div className="xl:px-4 xl:first:pl-0">
          <p className="flex items-center gap-1.5 text-caption text-fg-muted">
            <Users className="size-3.5" aria-hidden="true" /> Cliente
          </p>
          <Link href={`/clientes/${customer.id}`} className="mt-0.5 block truncate text-body font-semibold text-fg hover:text-accent">
            {customer.name}
          </Link>
        </div>
        <div className="xl:px-4">
          <p className="flex items-center gap-1.5 text-caption text-fg-muted">
            {isClimatizacao ? <Wind className="size-3.5" aria-hidden="true" /> : <Sofa className="size-3.5" aria-hidden="true" />} {isClimatizacao ? "Equipamento" : "Móvel"}
          </p>
          <p className="mt-0.5 truncate text-body font-semibold text-fg" title={piecesLabel}>
            {piecesLabel}
          </p>
        </div>
        <div className="xl:px-4">
          <p className="flex items-center gap-1.5 text-caption text-fg-muted">
            <CalendarDays className="size-3.5" aria-hidden="true" /> Recebimento
          </p>
          <p className="mt-0.5 text-body font-semibold text-fg tabular">{formatDate(order.createdAt)}</p>
        </div>
        <div className="xl:px-4">
          <p className="flex items-center gap-1.5 text-caption text-fg-muted">
            <CalendarClock className="size-3.5" aria-hidden="true" /> Entrega prometida
          </p>
          <p className={cn("mt-0.5 text-body font-semibold tabular", display === "atrasada" ? "text-danger" : "text-fg")}>
            {formatDate(order.deadline)}
          </p>
        </div>
        <div className="col-span-2 flex items-center sm:col-span-1 xl:px-4 xl:last:pr-0">
          <StatusBadge status={display} />
        </div>
      </section>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-heading font-bold text-fg">
              {isClimatizacao ? "Acompanhamento da visita" : isReforma ? "Trilha da reforma" : "Acompanhamento do atendimento"}
            </h2>
            <p className="text-caption text-fg-soft">
              {isClimatizacao
                ? "Diagnóstico, execução e teste. A OS só fica pronta com o checklist concluído."
                : isReforma
                  ? "Etapas de oficina. O status macro acompanha a peça mais atrasada."
                  : "Do agendamento à finalização. A equipe avança a etapa no checklist abaixo."}
            </p>
          </div>
          <span className="text-caption font-semibold text-fg-soft tabular">{progress}% concluído</span>
        </div>
        <div className="mt-4">
          <TrailStepper steps={trailSteps} label={isClimatizacao ? "Etapas da visita técnica" : isReforma ? "Etapas da reforma" : "Etapas do atendimento"} />
        </div>
      </Card>

      <div className="xl:hidden">
        <OrderSummaryCard
          piecesLabel={piecesLabel}
          customerName={customer.name}
          address={address}
          scheduledWindow={scheduledWindow}
          totalCents={order.totalCents}
          method={method}
          methodStatus={methodStatus}
          mapsHref={mapsHref}
          whatsappHref={whatsappHref}
          isReforma={isReforma}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <ClipboardIcon />
                {isClimatizacao ? "Checklist técnico" : isReforma ? "Escopo aprovado" : "Checklist do atendimento"}
              </h2>
              {order.status === "cancelada" ? (
                <Badge tone="neutral" dot>
                  Cancelada
                </Badge>
              ) : order.status === "orcada" ? (
                <Badge tone="warning" dot>
                  Aguardando aprovação
                </Badge>
              ) : (
                <Badge tone="success" dot>
                  Aprovado pelo cliente
                </Badge>
              )}
            </div>

            <div className="mt-3 flex flex-col gap-4">
              {order.items.map((item) => {
                const sequence = stageSequenceFor(item.services, item.line);
                const unit = equipment.find((entry) => entry.id === item.equipmentId);
                return (
                  <div key={item.id} className="rounded-field border border-border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-body font-semibold text-fg">{item.piece}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1">
                          {item.services.map((service) => (
                            <Badge key={service} tone="neutral" dot={false}>
                              {SERVICE_LABEL[service]}
                            </Badge>
                          ))}
                          <span className="text-caption font-semibold text-fg-soft tabular">{formatBRL(item.priceCents)}</span>
                        </p>
                        {unit ? (
                          <p className="mt-1 flex flex-wrap items-center gap-1 text-caption text-fg-soft">
                            <Wind className="size-3.5" aria-hidden="true" />
                            {unit.brand} {unit.model}
                            {unit.environment ? ` · ${unit.environment}` : ""}
                            {unit.serial ? ` · ${unit.serial}` : ""}
                          </p>
                        ) : null}
                      </div>
                      <span className="text-caption text-fg-muted tabular">
                        Etapa {sequence.indexOf(item.stage) + 1} de {sequence.length}
                      </span>                    </div>

                    <ul className="mt-2 flex flex-col gap-0.5">
                      {sequence.map((step) => {
                        const stepIndex = sequence.indexOf(step);
                        const itemIndex = sequence.indexOf(item.stage);
                        const state: TrailState =
                          item.stage === "entrega"
                            ? "done"
                            : stepIndex < itemIndex
                              ? "done"
                              : stepIndex === itemIndex
                                ? "current"
                                : "pending";
                        const dateEntry = item.stageHistory.find((entry) => entry.stage === step);
                        return (
                          <ChecklistRow
                            key={step}
                            state={state}
                            label={STAGE_CONFIG[step].label}
                            detail={dateEntry ? formatDateTime(dateEntry.at) : undefined}
                            action={
                              state === "current" && stepEditable(order.status, canTransition) ? (
                                <StageAdvanceButton
                                  orderId={order.id}
                                  itemId={item.id}
                                  piece={item.piece}
                                  nextStage={nextStageForItem(item)}
                                />
                              ) : undefined
                            }
                          />
                        );
                      })}
                    </ul>

                    {lineForServices(item.services, item.line) === "climatizacao" ? (
                      <AcChecklist
                        orderId={order.id}
                        itemId={item.id}
                        checklist={item.checklist}
                        measurements={item.measurements}
                        disabled={order.status === "cancelada" || !canTransition}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {isReforma ? (
              <div className="mt-3 grid gap-3 rounded-field bg-accent-soft p-3 sm:grid-cols-2">
                <div>
                  <p className="text-caption text-fg-soft">Total do orçamento</p>
                  <p className="text-title font-extrabold text-fg tabular">{formatBRL(order.totalCents)}</p>
                </div>
                <div className="flex flex-col gap-1 sm:border-l sm:border-accent/40 sm:pl-3">
                  <div className="flex items-center justify-between gap-2 text-caption">
                    <span className="text-fg-soft">Sinal (pago)</span>
                    <span className="flex items-center gap-1.5 font-semibold text-fg tabular">
                      {formatBRL(paidCents)}
                      {paidCents > 0 ? <Badge tone="success" dot={false}>Pago</Badge> : null}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-caption">
                    <span className="text-fg-soft">Saldo na entrega</span>
                    <span className="font-semibold text-fg tabular">{formatBRL(balanceCents)}</span>
                  </div>
                </div>
              </div>
            ) : null}

            {order.status === "aprovada" && canTransition ? (
              <p className="mt-3 flex items-start gap-1.5 text-caption text-fg-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                OS aprovada. Use o botão de cada etapa no checklist para iniciar a produção.
              </p>
            ) : null}
          </Card>

          {isClimatizacao || isReforma || movements.length > 0 ? (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <Package className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Materiais e rastreabilidade
                </h2>
                <LinkButton href="/estoque" variant="secondary" size="sm">
                  Ver estoque
                </LinkButton>
              </div>

              {movements.length === 0 ? (
                <p className="mt-3 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                  Nenhuma saída de estoque vinculada a esta OS. Registre o consumo no estoque para rastrear materiais.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-body">
                    <caption className="sr-only">Materiais utilizados nesta ordem de serviço</caption>
                    <thead>
                      <tr className="border-b border-border text-caption text-fg-soft uppercase">
                        <th scope="col" className="py-2 pr-2 font-semibold">Material</th>
                        <th scope="col" className="px-2 py-2 text-right font-semibold">Qtd.</th>
                        <th scope="col" className="px-2 py-2 font-semibold">Movimento</th>
                        <th scope="col" className="py-2 pl-2 font-semibold">Data</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map((movement) => {
                        const tone =
                          movement.type === "saida" ? "success" : movement.type === "entrada" ? "neutral" : "info";
                        const label =
                          movement.type === "saida" ? "Utilizado" : movement.type === "entrada" ? "Devolvido" : "Ajuste";
                        const unit = stockUnit.get(movement.stockItemId) ?? "";
                        return (
                          <tr key={movement.id} className="border-b border-border last:border-0">
                            <td className="py-2 pr-2 font-medium text-fg">{movement.itemName}</td>
                            <td className="px-2 py-2 text-right text-fg-soft tabular">
                              {formatQuantidade(movement.quantity)} {unit}
                            </td>
                            <td className="px-2 py-2">
                              <Badge tone={tone} dot={false}>
                                {label}
                              </Badge>
                            </td>
                            <td className="py-2 pl-2 text-fg-muted tabular">{formatDate(movement.createdAt)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-caption text-fg-muted">
                Consumo registrado pelo estoque. A baixa acontece ao lançar a saída vinculada à OS.
              </p>
            </Card>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <ImageIcon className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                Fotos e acompanhamento
              </h2>
              {canWrite ? <span className="text-caption text-fg-muted">até 8 MB por foto</span> : null}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <figure className="relative overflow-hidden rounded-card border border-border">
                {realBefore ? (
                  <Image
                    src={`/api/fotos/${realBefore.id}`}
                    alt={`Antes — ${piecesLabel}`}
                    width={640}
                    height={480}
                    unoptimized
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <Image
                    src={demoBefore}
                    alt={`Antes — ${piecesLabel} (imagem de demonstração)`}
                    width={640}
                    height={480}
                    className="aspect-[4/3] w-full object-cover"
                  />
                )}
                <figcaption className="absolute top-2 left-2 rounded-pill bg-fg/85 px-2.5 py-1 text-caption font-semibold text-canvas">
                  Antes
                </figcaption>
              </figure>
              <figure className="relative overflow-hidden rounded-card border border-border">
                {realAfter ? (
                  <Image
                    src={`/api/fotos/${realAfter.id}`}
                    alt={`Depois — ${piecesLabel}`}
                    width={640}
                    height={480}
                    unoptimized
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <Image
                    src={demoAfter}
                    alt={`Depois — ${piecesLabel} (imagem de demonstração)`}
                    width={640}
                    height={480}
                    className="aspect-[4/3] w-full object-cover"
                  />
                )}
                <figcaption className="absolute top-2 left-2 rounded-pill bg-accent px-2.5 py-1 text-caption font-semibold text-on-primary">
                  Depois
                </figcaption>
              </figure>
            </div>
            {!realBefore || !realAfter ? (
              <p className="mt-2 text-caption text-fg-muted">
                {isClimatizacao ? "Fotos de demonstração da climatização." : isReforma ? "Fotos de demonstração da reforma." : "Fotos de demonstração da higienização."} As imagens
                reais aparecem quando a equipe anexa antes e depois.
              </p>
            ) : null}

            {canWrite && order.status !== "cancelada" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {(["antes", "depois", "detalhe"] as const).map((kind) => (
                  <PhotoUpload
                    key={kind}
                    workOrderId={order.id}
                    kind={kind}
                    label={`+ ${kind === "detalhe" ? "Detalhe" : kind === "antes" ? "Antes" : "Depois"}`}
                  />
                ))}
              </div>
            ) : null}
          </Card>

          {isReforma ? (
            <Card className="p-4">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <Layers className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                Aprovação de tecido
              </h2>
              <div className="mt-3 flex items-start gap-3 rounded-field border border-border p-3">
                <span className="flex size-16 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-fg-muted">
                  <Layers className="size-6" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-body font-semibold text-fg">Nenhum tecido aprovado</p>
                  <p className="mt-0.5 text-caption text-fg-soft">
                    A especificação de tecido (material, cor e fornecedor) ainda não foi registrada nesta OS.
                  </p>
                </div>
              </div>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-field text-caption font-semibold text-accent hover:underline"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                Solicitar aprovação pelo WhatsApp
              </a>
            </Card>
          ) : null}

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <Pencil className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
              Assinatura do cliente
            </h2>
            {quote?.approvedAt ? (
              <div className="mt-3 rounded-field border border-border bg-surface-sunken p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body font-semibold text-fg">{customer.name}</p>
                  <Badge tone="success" dot={false}>
                    Aprovação registrada
                  </Badge>
                </div>
                <p className="mt-2 border-b border-border pb-1 text-title font-semibold italic text-fg-soft">
                  {customer.name}
                </p>
                <p className="mt-1 text-caption text-fg-muted">
                  {formatDateTime(quote.approvedAt)} · {quoteNumberLabel(quote.number)}
                </p>
              </div>
            ) : (
              <div className="mt-3">
                <div className="rounded-field border border-dashed border-border px-3 py-5 text-center">
                  <p className="text-body font-semibold text-fg">Sem assinatura registrada</p>
                  <p className="mt-0.5 text-caption text-fg-soft">
                    A assinatura digital no local ainda não está disponível. Registre a aprovação pelo orçamento.
                  </p>
                </div>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-field text-caption font-semibold text-accent hover:underline"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Avisar cliente pelo WhatsApp
                </a>
              </div>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <Clock className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
              Registro do atendimento
            </h2>
            {timeline.length === 0 ? (
              <p className="mt-3 text-body text-fg-muted">Nenhum registro ainda.</p>
            ) : (
              <ol className="mt-3 flex flex-col">
                {timeline.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
                    {index < timeline.length - 1 ? (
                      <span className="absolute top-5 bottom-0 left-2 w-px bg-border" aria-hidden="true" />
                    ) : null}
                    <span className="relative z-10 mt-1.5 size-2.5 shrink-0 rounded-pill bg-accent" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-caption text-fg-muted tabular">
                        {formatDate(entry.at)} · {formatTime(entry.at)}
                      </p>
                      <p className="text-body text-fg">
                        {entry.label}
                        {entry.actor ? <span className="text-fg-soft"> · {entry.actor}</span> : null}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-4" aria-label="Ações e prazos da OS">
          <div className="hidden xl:block">
            <OrderSummaryCard
              piecesLabel={piecesLabel}
              customerName={customer.name}
              address={address}
              scheduledWindow={scheduledWindow}
              totalCents={order.totalCents}
              method={method}
              methodStatus={methodStatus}
              mapsHref={mapsHref}
              whatsappHref={whatsappHref}
              isReforma={isReforma}
            />
          </div>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <Users className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
              Prazo e responsável
            </h2>
            <div className="mt-3 flex items-center gap-2.5">
              {assigneePhoto ? (
                <Image
                  src={assigneePhoto}
                  alt={`Foto de ${assignee?.name}`}
                  width={48}
                  height={48}
                  className="size-10 rounded-pill border border-border object-cover"
                />
              ) : (
                <span className="flex size-10 items-center justify-center rounded-pill bg-accent-soft text-caption font-bold text-accent" aria-hidden="true">
                  {assignee ? assignee.name.slice(0, 2).toUpperCase() : "—"}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-caption text-fg-muted">Responsável</p>
                <p className="truncate text-body font-semibold text-fg">{assignee?.name ?? "Não atribuída"}</p>
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between gap-2 text-caption">
                <span className="text-fg-soft">Progresso da produção</span>
                <span className="font-semibold text-fg tabular">{progress}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-pill bg-surface-sunken" aria-hidden="true">
                <div className="h-full rounded-pill bg-accent" style={{ width: `${progress}%` }} />
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
              <div>
                <dt className="flex items-center gap-1 text-caption text-fg-muted">
                  <CalendarDays className="size-3.5" aria-hidden="true" /> Recebimento
                </dt>
                <dd className="text-body font-semibold text-fg tabular">{formatDate(order.createdAt)}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-caption text-fg-muted">
                  <CalendarClock className="size-3.5" aria-hidden="true" /> Entrega prometida
                </dt>
                <dd className={cn("text-body font-semibold tabular", display === "atrasada" ? "text-danger" : "text-fg")}>
                  {formatDate(order.deadline)}
                </dd>
              </div>
            </dl>

            {display === "atrasada" ? (
              <p className="mt-3 flex items-start gap-2 rounded-field border border-warning/40 bg-tone-warning px-3 py-2 text-caption text-warning">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                Risco de atraso na data prometida. Combine um novo prazo e mantenha o cliente atualizado.
              </p>
            ) : null}
          </Card>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <Receipt className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                Contas a receber
              </h2>
              {canFinance && order.status !== "cancelada" && availableCents > 0 ? (
                <PaymentDialog
                  orders={[
                    {
                      id: order.id,
                      number: order.number,
                      customerName: customer.name,
                      totalCents: order.totalCents,
                      paidCents,
                      pendingCents,
                      balanceCents: availableCents,
                      delivered: order.status === "entregue",
                    },
                  ]}
                  fixedOrderId={order.id}
                  trigger={
                    <Button size="sm" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />}>
                      Lançar
                    </Button>
                  }
                />
              ) : null}
            </div>
            <p className="mt-1 text-caption text-fg-soft">
              {order.status === "entregue"
                ? "OS entregue: o valor disponível pode virar conta a receber."
                : "Lançamentos financeiros vinculados a esta OS."}
            </p>

            {payments.length === 0 ? (
              <p className="mt-3 rounded-field border border-dashed border-border px-3 py-4 text-caption text-fg-muted">
                Nenhuma conta lançada. Use “Lançar” para registrar o valor a receber.
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {payments.map((payment) => {
                  const overdue = payment.status === "pendente" && new Date(payment.dueDate).getTime() < Date.now();
                  const tone = payment.status === "pago" ? "success" : payment.status === "estornado" ? "neutral" : "warning";
                  return (
                    <li key={payment.id} className="rounded-field border border-border p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-body font-semibold text-fg tabular">{formatBRL(payment.amountCents)}</p>
                        <Badge tone={overdue ? "danger" : tone} dot={false}>
                          {overdue ? "Atrasado" : messages.paymentStatus[payment.status]}
                        </Badge>
                      </div>
                      <p className="mt-1 text-caption text-fg-soft">
                        {messages.paymentMethod[payment.method]} · vence {formatDate(payment.dueDate)}
                        {payment.paidAt ? ` · pago em ${formatDate(payment.paidAt)}` : ""}
                      </p>
                      {payment.status === "pendente" && canFinance ? (
                        <div className="mt-2">
                          <MarkPaidButton paymentId={payment.id} amountCents={payment.amountCents} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-caption">
              <span className="text-fg-soft">Recebido {formatBRL(paidCents)}</span>
              <span className="font-semibold text-fg tabular">Em aberto {formatBRL(balanceCents)}</span>
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <Truck className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                Retirada e entrega
              </h2>
              <Link
                href={`/agenda?data=${dateKey(order.deadline)}&visao=dia`}
                className="inline-flex min-h-9 items-center gap-1 rounded-field text-caption font-semibold text-accent hover:underline"
              >
                Editar
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>

            {appointments.length === 0 ? (
              <div className="mt-3">
                <p className="text-body text-fg-muted">Nenhum compromisso agendado.</p>
                <LinkButton
                  href={`/agenda?data=${dateKey(order.deadline)}&visao=dia`}
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                >
                  Ver agenda
                </LinkButton>
              </div>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {appointments.map((appointment) => {
                  const Icon = APPOINTMENT_ICON[appointment.type];
                  const done = new Date(appointment.endsAt).getTime() < Date.now() || order.status === "entregue";
                  return (
                    <li key={appointment.id} className="rounded-field border border-border p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-1.5 text-body font-semibold text-fg">
                          <Icon className="size-4 shrink-0 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                          <span className="truncate">{APPOINTMENT_LABEL[appointment.type]}</span>
                        </p>
                        <Badge tone={done ? "success" : "neutral"} dot={false}>
                          {done ? "Concluída" : "Agendada"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-caption text-fg-soft tabular">
                        {formatDate(appointment.startsAt)} · {formatTime(appointment.startsAt)} –{" "}
                        {formatTime(appointment.endsAt)}
                      </p>
                      {appointment.notes ? (
                        <p className="truncate text-caption text-fg-muted">{appointment.notes}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {!canManageSchedule ? (
              <p className="mt-2 text-caption text-fg-muted">Seu perfil pode consultar, mas não reagendar.</p>
            ) : null}
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <Pencil className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
              Observações
            </h2>
            <div className="mt-3">
              {canWrite ? (
                <OrderNotesEditor orderId={order.id} initialNotes={order.internalNotes ?? ""} />
              ) : (
                <div>
                  <p className="text-caption font-semibold text-fg-soft">Notas internas</p>
                  <p className="mt-1 whitespace-pre-line text-body text-fg-soft">
                    {order.internalNotes || "Nenhuma nota interna registrada."}
                  </p>
                  <p className="mt-2 text-caption text-fg-muted">Seu perfil pode ler, mas não alterar as notas.</p>
                </div>
              )}
              {order.notes ? (
                <div className="mt-3 border-t border-border pt-3">
                  <p className="text-caption font-semibold text-fg-soft">Observação do cliente</p>
                  <p className="mt-1 whitespace-pre-line text-body text-fg-soft">{order.notes}</p>
                </div>
              ) : null}
            </div>
          </Card>

          {quote ? (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                  <FileText className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
                  Orçamento de origem
                </h2>
                <QuoteStatusBadge status={quote.status} />
              </div>
              <Link
                href={`/orcamentos/${quote.id}`}
                className="mt-2 flex min-h-11 items-center justify-between gap-2 rounded-field border border-border px-3 hover:bg-surface-hover"
              >
                <span className="text-body font-semibold text-fg">{quoteNumberLabel(quote.number)}</span>
                <span className="text-caption text-fg-soft tabular">{formatBRL(quote.totalCents)}</span>
              </Link>
            </Card>
          ) : null}

          {canCancelOrder && canCancel(order.status) ? (
            <CancelOrderDialog
              orderId={order.id}
              orderNumber={order.number}
              trigger={
                <Button variant="secondary" fullWidth className="text-danger">
                  Cancelar OS
                </Button>
              }
            />
          ) : null}

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-pill bg-primary px-4 text-body font-semibold text-on-primary shadow-e1 transition-fast hover:bg-primary-hover"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            Atualizar cliente pelo WhatsApp
          </a>
        </aside>
      </div>

      <Card className="p-4 print:hidden">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-fg">
              {order.status === "entregue"
                ? "OS entregue — nenhuma ação pendente."
                : order.status === "cancelada"
                  ? "OS cancelada — somente leitura."
                  : order.status === "pronta"
                    ? isClimatizacao ? "Equipamentos prontos. Registre a entrega quando o cliente receber." : "Peças prontas. Registre a entrega quando o cliente receber."
                    : order.status === "orcada"
                      ? "Aprove a OS para iniciar a produção."
                      : isClimatizacao ? "Finalize a visita quando todos os equipamentos concluírem o checklist." : "Finalize o atendimento quando todas as peças concluírem a produção."}
            </p>
            <p className="text-caption text-fg-soft">
              {numberLabel} · {customer.name} · {formatBRL(order.totalCents)}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:w-72">
            <OrderPrimaryAction orderId={order.id} status={order.status} canTransition={canTransition} />
            <Link
              href="#notas"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              Adicionar observação
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}

function stepEditable(status: string, canTransition: boolean) {
  return canTransition && ["aprovada", "em_lavagem", "em_reforma", "em_manutencao"].includes(status);
}

function ClipboardIcon() {
  return <ClipboardList className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />;
}

function OrderSummaryCard({
  piecesLabel,
  customerName,
  address,
  scheduledWindow,
  totalCents,
  method,
  methodStatus,
  mapsHref,
  whatsappHref,
  isReforma,
}: {
  piecesLabel: string;
  customerName: string;
  address?: Address;
  scheduledWindow: string | null;
  totalCents: number;
  method?: PaymentMethod;
  methodStatus?: PaymentStatus;
  mapsHref: string | null;
  whatsappHref: string;
  isReforma: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="rounded-field bg-accent-soft p-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-field bg-surface text-accent">
            {isReforma ? (
              <Hammer className="size-5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Sofa className="size-5" strokeWidth={1.8} aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-body font-semibold text-fg">{piecesLabel}</p>
            <p className="truncate text-caption text-fg-soft">Cliente: {customerName}</p>
          </div>
        </div>
        <dl className="mt-3 flex flex-col gap-1.5 text-caption">
          <div className="flex items-start gap-1.5 text-fg-soft">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <dd>
              {address ? `${address.district}, ${address.city} — ${address.state}` : "Endereço não informado"}
            </dd>
          </div>
          {scheduledWindow ? (
            <div className="flex items-center gap-1.5 text-fg-soft">
              <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
              <dd className="tabular">Agendado: {scheduledWindow}</dd>
            </div>
          ) : null}
        </dl>
        <div className="mt-3 flex items-end justify-between gap-2 border-t border-accent/30 pt-3">
          <div>
            <p className="text-caption text-fg-soft">Total</p>
            <p className="text-title font-extrabold text-fg tabular">{formatBRL(totalCents)}</p>
          </div>
          <div className="text-right">
            {method ? (
              <span className="inline-flex items-center gap-1 text-caption text-fg-soft">
                <QrCode className="size-3.5" aria-hidden="true" />
                {messages.paymentMethod[method]}
              </span>
            ) : null}
            {methodStatus ? (
              <Badge tone={PAYMENT_TONE[methodStatus]} dot>
                {PAYMENT_LABEL[methodStatus]}
              </Badge>
            ) : (
              <Badge tone="neutral" dot>
                Sem pagamento
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {mapsHref ? (
          <LinkButton
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            icon={<Navigation className="size-4" aria-hidden="true" />}
            fullWidth
          >
            Abrir rota
          </LinkButton>
        ) : (
          <Button fullWidth disabled>
            Sem endereço para rota
          </Button>
        )}
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          Avisar cliente
        </a>
      </div>
    </Card>
  );
}
