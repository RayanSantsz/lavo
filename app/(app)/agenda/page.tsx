import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MapPin,
  Plus,
  Route,
  Truck,
  Users,
  Utensils,
} from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import {
  getSettings,
  listSchedule,
} from "@/server/data/queries";
import type { Address } from "@/domain/entities";
import { LinkButton } from "@/components/ui/link-button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { WeekGrid, type AgendaDay, type AgendaEvent } from "@/components/feature/schedule/week-grid";
import { RescheduleDialog } from "@/components/feature/schedule/reschedule-dialog";
import { dateKey, formatDate, formatDayMonth, formatTime, formatWeekday, TIME_ZONE } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Agenda e rotas" };

const DAY_MS = 86_400_000;
const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const TYPE_LABEL = { coleta: "Coleta", servico: "Serviço", entrega: "Entrega", manutencao: "Manutenção" } as const;
const TYPE_TONE = { coleta: "info", servico: "accent", entrega: "success", manutencao: "warning" } as const;

function parseAnchor(value?: string) {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T12:00:00-03:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date(`${dateKey()}T12:00:00-03:00`);
}

function spanLabel(first: string, last: string) {
  const minutes = Math.max(0, Math.round((new Date(last).getTime() - new Date(first).getTime()) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours <= 0) return `${rest}min`;
  return rest > 0 ? `${hours}h ${rest}min` : `${hours}h`;
}

function distanceKm(from: Address, to: Address) {
  if (
    typeof from.latitude !== "number" ||
    typeof from.longitude !== "number" ||
    typeof to.latitude !== "number" ||
    typeof to.longitude !== "number"
  ) {
    return null;
  }
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(to.latitude - from.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(earthKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function MenuItem({
  href,
  children,
  active,
}: {
  href: string;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-field px-3 text-body transition-fast hover:bg-surface-hover",
        active ? "font-semibold text-fg" : "text-fg-soft hover:text-fg",
      )}
      aria-current={active ? "page" : undefined}
    >
      {active ? <Check className="size-4 shrink-0 text-accent" aria-hidden="true" /> : <span className="size-4 shrink-0" aria-hidden="true" />}
      <span className="flex-1">{children}</span>
    </Link>
  );
}

function AppointmentRow({ item, canReschedule }: { item: AgendaEvent; canReschedule: boolean }) {
  return (
    <li className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex shrink-0 items-baseline gap-2 sm:w-20 sm:flex-col sm:items-start sm:gap-0">
          <p className="text-heading font-bold text-fg tabular">{formatTime(item.startsAt)}</p>
          <p className="text-caption text-fg-muted tabular">até {formatTime(item.endsAt)}</p>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={TYPE_TONE[item.type]} dot={false}>
              {TYPE_LABEL[item.type]}
            </Badge>
            <StatusBadge status={item.displayStatus} />
            {item.conflict ? (
              <Badge tone="danger" dot>
                Conflito de horário
              </Badge>
            ) : null}
          </div>

          <Link
            href={`/ordens/${item.workOrderId}`}
            className="mt-1.5 inline-flex min-h-9 items-center gap-1 rounded-field text-body font-semibold text-fg hover:text-accent"
          >
            {item.customerName}
            <span className="text-caption font-normal text-fg-muted tabular">
              · OS-{String(item.orderNumber).padStart(4, "0")}
            </span>
          </Link>

          {item.serviceLabel ? (
            <p className="text-caption text-fg-soft">{item.serviceLabel}</p>
          ) : null}
          <p className="mt-0.5 flex items-start gap-1.5 text-caption text-fg-soft">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {item.address
              ? `${item.address.street}, ${item.address.number} — ${item.address.district}, ${item.address.city}`
              : "Endereço não informado"}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-caption text-fg-muted">
            <Users className="size-3.5 shrink-0" aria-hidden="true" />
            {item.assigneeName ?? "Sem responsável definido"}
          </p>
          {item.notes ? <p className="mt-1 text-caption text-fg-muted">{item.notes}</p> : null}
          {item.conflict ? (
            <p className="mt-1 flex items-start gap-1.5 text-caption text-danger">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Este horário se sobrepõe a outro compromisso do mesmo responsável. Reagende um dos dois.
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch">
          <LinkButton href={`/ordens/${item.workOrderId}`} variant="secondary" size="sm">
            Abrir OS
          </LinkButton>
          {canReschedule ? (
            <RescheduleDialog
              appointmentId={item.id}
              startsAt={item.startsAt}
              endsAt={item.endsAt}
              customerName={item.customerName}
              orderNumber={item.orderNumber}
            />
          ) : null}
        </div>
      </div>
    </li>
  );
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ data?: string; visao?: string; equipe?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const view = params.visao === "dia" ? "dia" : "semana";
  const anchor = parseAnchor(params.data);
  const anchorKey = dateKey(anchor);
  const todayKey = dateKey();

  const anchorMidnight = new Date(`${anchorKey}T00:00:00-03:00`);
  const weekdayShort = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: TIME_ZONE }).format(anchor);
  const mondayOffset = WEEKDAY_INDEX[weekdayShort] ?? 0;

  const rangeStart = view === "semana" ? new Date(anchorMidnight.getTime() - mondayOffset * DAY_MS) : anchorMidnight;
  const rangeEnd =
    view === "semana" ? new Date(rangeStart.getTime() + 7 * DAY_MS - 1) : new Date(rangeStart.getTime() + DAY_MS - 1);

  const settings = await getSettings(user.tenantId);
  const team = (settings?.users ?? []).filter(
    (member) => member.active && (member.role === "technician" || member.role === "attendant"),
  );
  const teamId = team.some((member) => member.id === params.equipe) ? params.equipe : undefined;

  const schedule = await listSchedule(user.tenantId, { from: rangeStart, to: rangeEnd, assigneeId: teamId });

  const events: AgendaEvent[] = schedule;

  const conflictCount = events.filter((event) => event.conflict).length;
  const canManageSchedule = can(user.role, "schedule:write");
  const canCreateOrder = can(user.role, "orders:write");

  const eventsByDay = new Map<string, AgendaEvent[]>();
  for (const event of events) {
    const key = dateKey(event.startsAt);
    const bucket = eventsByDay.get(key) ?? [];
    bucket.push(event);
    eventsByDay.set(key, bucket);
  }

  const weekDays: AgendaDay[] = Array.from({ length: 7 }).map((_, index) => {
    const date = new Date(rangeStart.getTime() + index * DAY_MS + 12 * 3_600_000);
    const key = dateKey(date);
    return { key, date: date.toISOString(), items: eventsByDay.get(key) ?? [], weekend: index >= 5 };
  });

  const dayItems = eventsByDay.get(anchorKey) ?? [];
  const weekTotal = weekDays.reduce((sum, day) => sum + day.items.length, 0);
  const isToday = anchorKey === todayKey;
  const currentWeek = todayKey >= weekDays[0]!.key && todayKey <= weekDays[6]!.key;

  function hrefFor(key: string, nextView: "dia" | "semana" = view, nextTeam: string | undefined = teamId) {
    const search = new URLSearchParams();
    search.set("data", key);
    search.set("visao", nextView);
    if (nextTeam) search.set("equipe", nextTeam);
    return `/agenda?${search.toString()}`;
  }

  const step = view === "semana" ? 7 : 1;
  const previousKey = dateKey(new Date(anchor.getTime() - step * DAY_MS));
  const nextKey = dateKey(new Date(anchor.getTime() + step * DAY_MS));

  const periodLabel =
    view === "semana"
      ? currentWeek
        ? "Esta semana"
        : `Semana de ${formatDayMonth(weekDays[0]!.date)}`
      : isToday
        ? "Hoje"
        : formatDate(anchor);

  const stops = events.filter((event) => event.address);
  const stopNames = [
    ...new Set(stops.map((stop) => stop.assigneeName).filter((name): name is string => Boolean(name))),
  ].map((name) => name.split(" ")[0]);
  const routeTitle =
    stopNames.length === 0
      ? "Rota da equipe"
      : stopNames.length === 1
        ? `Rota da equipe · ${stopNames[0]}`
        : stopNames.length === 2
          ? `Rota da equipe · ${stopNames[0]} e ${stopNames[1]}`
          : `Rota da equipe · ${stopNames.length} técnicos`;

  const visibleStops = stops.slice(0, 6);
  const stopDays = new Set(stops.map((stop) => dateKey(stop.startsAt))).size;
  const routeChip =
    stops.length === 0
      ? "Sem paradas"
      : view === "semana"
        ? `${stops.length} ${stops.length === 1 ? "parada" : "paradas"} · ${stopDays} ${stopDays === 1 ? "dia" : "dias"}`
        : `${stops.length} ${stops.length === 1 ? "parada" : "paradas"} · ${spanLabel(
            stops[0]!.startsAt,
            stops[stops.length - 1]!.endsAt,
          )}`;
  const routeTeamName = teamId ? team.find((member) => member.id === teamId)?.name : undefined;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-card bg-accent-soft text-accent">
            <CalendarDays className="size-6" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h1 className="text-display font-extrabold text-fg">Agenda e rotas</h1>
        </div>
        <p className="text-caption text-fg-muted sm:text-right">
          {view === "semana" ? `${weekTotal} compromissos na semana` : `${dayItems.length} compromissos no dia`}
          {conflictCount > 0 ? ` · ${conflictCount} com conflito` : ""}
        </p>
      </header>

      <section aria-label="Navegação da agenda" className="card-surface flex flex-col gap-2 p-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex items-center gap-1">
          <Link
            href={hrefFor(previousKey)}
            aria-label={view === "semana" ? "Semana anterior" : "Dia anterior"}
            className="inline-flex size-11 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>

          <details className="group relative">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-field border border-border bg-surface px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
              {periodLabel}
              <ChevronDown className="size-4 text-fg-muted transition-fast group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="absolute top-full left-0 z-dropdown mt-2 w-60 rounded-card border border-border bg-surface p-1 shadow-e2">
              <MenuItem href={hrefFor(todayKey, "dia")}>Hoje (dia)</MenuItem>
              <MenuItem href={hrefFor(todayKey, "semana")} active={view === "semana" && currentWeek}>
                Esta semana
              </MenuItem>
              <MenuItem href={hrefFor(previousKey)}>Período anterior</MenuItem>
              <MenuItem href={hrefFor(nextKey)}>Próximo período</MenuItem>
            </div>
          </details>

          <Link
            href={hrefFor(nextKey)}
            aria-label={view === "semana" ? "Próxima semana" : "Próximo dia"}
            className="inline-flex size-11 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:ml-2">
          <Link
            href={hrefFor(todayKey)}
            className="inline-flex min-h-11 items-center rounded-pill bg-accent-soft px-4 text-body font-semibold text-accent transition-fast hover:bg-accent-soft/70"
          >
            Hoje
          </Link>
          <div className="inline-flex rounded-pill border border-border bg-surface-sunken p-1" role="group" aria-label="Visualização">
            {[
              { value: "dia" as const, label: "Dia" },
              { value: "semana" as const, label: "Semana" },
            ].map((option) => (
              <Link
                key={option.value}
                href={hrefFor(anchorKey, option.value)}
                aria-current={view === option.value ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center rounded-pill px-3 text-body font-semibold transition-fast",
                  view === option.value ? "bg-surface text-fg shadow-e1" : "text-fg-soft hover:text-fg",
                )}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
          <details className="group relative">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-field border border-border bg-surface px-3 text-body font-semibold text-fg transition-fast hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
              <Users className="size-4 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
              {routeTeamName ?? "Filtrar equipe"}
              <ChevronDown className="size-4 text-fg-muted transition-fast group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="absolute top-full right-0 z-dropdown mt-2 w-60 rounded-card border border-border bg-surface p-1 shadow-e2">
              <MenuItem href={hrefFor(anchorKey, view, undefined)} active={!teamId}>
                Toda a equipe
              </MenuItem>
              {team.map((member) => (
                <MenuItem key={member.id} href={hrefFor(anchorKey, view, member.id)} active={teamId === member.id}>
                  {member.name}
                </MenuItem>
              ))}
            </div>
          </details>

          {canCreateOrder ? (
            <LinkButton href="/ordens/nova" icon={<Plus className="size-4" aria-hidden="true" />}>
              Novo atendimento
            </LinkButton>
          ) : null}
        </div>
      </section>

      {conflictCount > 0 ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-card border border-danger/40 bg-tone-danger px-4 py-3 text-caption text-danger"
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {conflictCount} {conflictCount === 1 ? "compromisso" : "compromissos"} com choque de horário do mesmo
          responsável. Reagende antes de sair para a rota.
        </p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.85fr_1fr]">
        <div className="min-w-0">
          {view === "semana" ? (
            weekTotal === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Semana livre"
                description="Nenhum compromisso agendado neste período. Abra a visão do dia para começar pela data de hoje."
                action={<LinkButton href={hrefFor(todayKey, "dia")} variant="secondary">Ver hoje</LinkButton>}
              />
            ) : (
              <WeekGrid days={weekDays} todayKey={todayKey} />
            )
          ) : (
            <section className="card-surface p-4 sm:p-5" aria-labelledby="agenda-day">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="agenda-day" className="text-heading font-bold text-fg">
                  <span className="capitalize">{formatWeekday(anchor)}</span>, {formatDate(anchor)}
                </h2>
                <span className="text-caption text-fg-muted tabular">
                  {dayItems.length} {dayItems.length === 1 ? "compromisso" : "compromissos"}
                </span>
              </div>

              {dayItems.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarDays}
                  title="Nenhum compromisso neste dia"
                  description="Crie uma OS com agendamento ou consulte outra data para organizar a rota."
                  action={
                    canCreateOrder ? (
                      <LinkButton href="/ordens/nova" size="sm" variant="secondary">
                        Nova OS
                      </LinkButton>
                    ) : undefined
                  }
                  className="mt-4 border-0 shadow-none"
                />
              ) : (
                <ul className="mt-4 flex flex-col gap-2">
                  {dayItems.map((item) => (
                    <AppointmentRow key={item.id} item={item} canReschedule={canManageSchedule} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <aside aria-label="Rota da equipe" className="min-w-0">
          <section className="card-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-accent-soft text-accent">
                  <Truck className="size-4" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <h2 className="min-w-0 truncate text-heading font-bold text-fg">{routeTitle}</h2>
              </div>
              <span className="rounded-pill bg-accent-soft px-3 py-1 text-caption font-semibold whitespace-nowrap text-accent tabular">
                {routeChip}
              </span>
            </div>

            {stops.length === 0 ? (
              <p className="mt-4 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                Nenhuma parada com endereço neste período. Assim que as OS tiverem endereço, a rota aparece aqui.
              </p>
            ) : (
              <>
                <Image
                  src="/demo/rota-salvador.jpg"
                  alt="Mapa ilustrativo da rota da equipe em Salvador"
                  width={720}
                  height={360}
                  className="mt-3 h-40 w-full rounded-card border border-border object-cover sm:h-44"
                />

                <ol className="mt-4 flex flex-col">
                  {visibleStops.map((stop, index) => {
                    const previousStop = index > 0 ? visibleStops[index - 1] : undefined;
                    const km =
                      previousStop?.address && stop.address ? distanceKm(previousStop.address, stop.address) : null;
                    return (
                      <li key={stop.id} className="relative flex gap-3 pb-4 last:pb-0">
                        {index < visibleStops.length - 1 ? (
                          <span
                            className="absolute top-8 bottom-0 left-4 w-px bg-border"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-pill bg-primary text-caption font-bold text-on-primary tabular">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-body font-semibold text-fg">
                              {stop.address?.district ?? stop.address?.city ?? "Endereço"}
                            </p>
                            <span className="flex shrink-0 items-center gap-1 text-caption text-fg-muted tabular">
                              <MapPin className="size-3" aria-hidden="true" />
                              {km !== null ? `${km} km` : "—"}
                            </span>
                          </div>
                          <p className="truncate text-caption text-fg-soft">
                            {stop.address ? `${stop.address.street}, ${stop.address.number}` : ""}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-caption text-fg-muted tabular">
                            <Clock className="size-3" aria-hidden="true" />
                            {formatTime(stop.startsAt)} – {formatTime(stop.endsAt)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {stops.length > visibleStops.length ? (
                  <p className="mt-2 text-caption text-fg-muted">
                    + {stops.length - visibleStops.length} paradas no período.
                  </p>
                ) : null}
              </>
            )}

            <p className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-caption text-fg-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Rota ordenada pelos horários. Distâncias aparecem quando o endereço tem coordenadas geográficas; ajuste
              manual permitido.
            </p>
          </section>
        </aside>
      </div>

      <p className="flex items-center gap-2 text-caption text-fg-muted">
        <Utensils className="size-3.5" aria-hidden="true" />
        O bloco de almoço (12:00–13:00) é uma reserva fixa da equipe e some quando há atendimento no horário.
      </p>
      <p className="flex items-center gap-2 text-caption text-fg-muted">
        <Route className="size-3.5" aria-hidden="true" />
        Clique em um cartão para abrir a OS correspondente. Use Tab para navegar entre os compromissos.
      </p>
    </div>
  );
}
