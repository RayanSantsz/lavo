import type { Metadata } from "next";
import { AlertTriangle, CalendarDays, MapPin, Navigation, Truck } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can, orderReadScope } from "@/domain/permissions";
import { listDeliveries } from "@/server/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/states";
import { DeliveryCard, type DeliveryCardData } from "@/components/feature/deliveries/delivery-card";
import { dateKey, formatBRL, formatDate, formatWeekday } from "@/lib/format";

export const metadata: Metadata = { title: "Entregas" };

function addressQuery(address: NonNullable<DeliveryCardData["address"]>) {
  return [address.street, address.number, address.district, address.city, address.state, address.cep]
    .filter(Boolean)
    .join(", ");
}

function buildDayRoute(items: DeliveryCardData[]) {
  const points = items.filter((item) => item.address).map((item) => addressQuery(item.address!));
  if (points.length < 2) return null;
  const destination = points[points.length - 1]!;
  const waypoints = points.slice(0, -1).slice(0, 9);
  const search = new URLSearchParams({ api: "1", destination });
  if (waypoints.length > 0) search.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${search.toString()}`;
}

export default async function DeliveriesPage() {
  const user = await requireUser();
  const data = await listDeliveries(user.tenantId, new Date(), orderReadScope(user.role, user.id));

  const canRegister = can(user.role, "orders:transition");
  const today = new Date();

  function canRegisterFor(delivery: DeliveryCardData) {
    // Técnico só altera as próprias OS (mesma regra aplicada no servidor).
    return canRegister && (user.role !== "technician" || delivery.assigneeId === user.id);
  }

  const scheduled: DeliveryCardData[] = data.scheduled.map((item) => ({
    id: item.id,
    workOrderId: item.workOrderId,
    orderNumber: item.orderNumber,
    customerName: item.customerName,
    customerPhone: item.customerPhone,
    startsAt: item.startsAt,
    scheduled: true,
    address: item.address,
    displayStatus: item.displayStatus,
    paymentState: item.paymentState,
    totalCents: item.totalCents,
    assigneeId: item.assigneeId,
    assigneeName: item.assigneeName,
    notes: item.notes,
    conflict: item.conflict,
  }));

  const unscheduled: DeliveryCardData[] = data.readyWithoutSchedule.map((item) => ({
    id: item.id,
    workOrderId: item.workOrderId,
    orderNumber: item.orderNumber,
    customerName: item.customerName,
    customerPhone: item.customerPhone,
    startsAt: item.startsAt,
    scheduled: false,
    address: item.address,
    displayStatus: item.displayStatus,
    paymentState: item.paymentState,
    totalCents: item.totalCents,
    assigneeId: item.assigneeId,
    assigneeName: item.assigneeName,
    notes: item.notes,
    conflict: item.conflict,
  }));

  const all = [...scheduled, ...unscheduled];
  const openCents = all
    .filter((item) => item.paymentState !== "pago")
    .reduce((sum, item) => sum + item.totalCents, 0);
  const conflictCount = scheduled.filter((item) => item.conflict).length;
  const routeHref = buildDayRoute(scheduled);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={`${formatWeekday(today)} · ${formatDate(today)}`}
        title="Entregas"
        description={`${scheduled.length} ${scheduled.length === 1 ? "entrega agendada" : "entregas agendadas"} e ${unscheduled.length} ${
          unscheduled.length === 1 ? "OS pronta" : "OS prontas"
        } sem horário. ${formatBRL(openCents)} a receber na rota.`}
        actions={
          <>
            <LinkButton
              href={`/agenda?data=${dateKey(today)}&visao=dia`}
              variant="secondary"
              icon={<CalendarDays className="size-4" aria-hidden="true" />}
            >
              Ver agenda
            </LinkButton>
            {routeHref ? (
              <LinkButton
                href={routeHref}
                target="_blank"
                rel="noopener noreferrer"
                icon={<Navigation className="size-4" aria-hidden="true" />}
              >
                Abrir rota do dia
              </LinkButton>
            ) : null}
          </>
        }
      />

      {conflictCount > 0 ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-field border border-danger/40 bg-tone-danger px-3 py-2 text-caption text-danger"
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {conflictCount} {conflictCount === 1 ? "entrega" : "entregas"} com choque de horário do responsável. Ajuste na
          agenda antes de sair.
        </p>
      ) : null}

      {all.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="Nenhuma entrega para hoje"
          description="Quando uma OS fica pronta e a entrega é agendada, ela aparece aqui com endereço e status de pagamento."
          action={
            <LinkButton
              href={`/agenda?data=${dateKey(today)}&visao=dia`}
              variant="secondary"
              icon={<CalendarDays className="size-4" aria-hidden="true" />}
            >
              Abrir agenda
            </LinkButton>
          }
        />
      ) : (
        <>
          <section aria-labelledby="deliveries-scheduled">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="deliveries-scheduled" className="text-subtitle font-semibold text-fg">
                Agendadas para hoje
              </h2>
              <span className="text-caption text-fg-muted tabular">
                {scheduled.length} {scheduled.length === 1 ? "entrega" : "entregas"}
              </span>
            </div>

            {scheduled.length === 0 ? (
              <p className="flex items-center gap-2 rounded-card border border-dashed border-border px-4 py-6 text-body text-fg-muted">
                <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                Nenhuma entrega com horário marcado para hoje. Veja as OS prontas abaixo ou abra a agenda.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {scheduled.map((delivery) => (
                  <DeliveryCard key={delivery.id} delivery={delivery} canRegister={canRegisterFor(delivery)} />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="deliveries-ready">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="deliveries-ready" className="text-subtitle font-semibold text-fg">
                  Prontas sem agendamento
                </h2>
                <p className="text-caption text-fg-soft">
                  Produção concluída. Combine o horário com o cliente e registre a entrega.
                </p>
              </div>
              <span className="text-caption text-fg-muted tabular">
                {unscheduled.length} {unscheduled.length === 1 ? "OS" : "OS"}
              </span>
            </div>

            {unscheduled.length === 0 ? (
              <p className="flex items-center gap-2 rounded-card border border-dashed border-border px-4 py-6 text-body text-fg-muted">
                <Truck className="size-4 shrink-0" aria-hidden="true" />
                Nenhuma OS pronta aguardando entrega. Tudo que saiu da produção já tem horário.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {unscheduled.map((delivery) => (
                  <DeliveryCard key={delivery.id} delivery={delivery} canRegister={canRegisterFor(delivery)} />
                ))}
              </div>
            )}
          </section>

          <p className="flex items-start gap-2 text-caption text-fg-muted">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            A rota abre no Google Maps com os endereços do dia. Confirme o pagamento antes de sair: valores em aberto
            aparecem como “A cobrar” em cada card.
          </p>
        </>
      )}
    </div>
  );
}
