import Link from "next/link";
import { AlertTriangle, ChevronRight, Package, Sofa, Truck, Users, Utensils, Wind } from "lucide-react";
import type { ScheduleItem } from "@/server/data/queries";
import { formatDate, formatDayMonth, formatTime, formatWeekday, TIME_ZONE } from "@/lib/format";
import { cn } from "@/lib/cn";

export type AgendaEvent = ScheduleItem;

export interface AgendaDay {
  key: string;
  /** ISO com meio-dia no fuso de São Paulo, para formatar sem risco de virada. */
  date: string;
  items: AgendaEvent[];
  weekend?: boolean;
}

const START_HOUR = 8;
const END_HOUR = 18;
const ROW_HEIGHT = 62;
const BODY_HEIGHT = (END_HOUR - START_HOUR) * ROW_HEIGHT;
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, index) => START_HOUR + index);

const TYPE_ICON = { coleta: Package, servico: Sofa, entrega: Truck, manutencao: Wind } as const;

const TONE = {
  orcada: "border-border bg-surface-sunken text-fg",
  aprovada: "border-accent/40 bg-accent-soft text-fg",
  em_lavagem: "border-info/40 bg-tone-info text-fg",
  em_reforma: "border-warning/40 bg-tone-warning text-fg",
  em_manutencao: "border-warning/40 bg-tone-warning text-fg",
  pronta: "border-success/40 bg-tone-success text-fg",
  entregue: "border-border bg-surface-sunken text-fg",
  cancelada: "border-border bg-surface-sunken text-fg-muted",
} as const;

function minutesFromStart(value: string) {  const date = new Date(value);
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(date),
  );
  const minute = Number(
    new Intl.DateTimeFormat("pt-BR", { minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(date),
  );
  return (hour - START_HOUR) * 60 + minute;
}

function shortWeekday(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: TIME_ZONE })
    .format(new Date(value))
    .replace(".", "");
}

function shortName(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  return `${parts[0]} ${parts[parts.length - 1]![0]}.`;
}

function EventCard({ event }: { event: AgendaEvent }) {
  const top = Math.max(0, (minutesFromStart(event.startsAt) / 60) * ROW_HEIGHT) + 2;
  const durationMinutes = Math.max(
    30,
    Math.round((new Date(event.endsAt).getTime() - new Date(event.startsAt).getTime()) / 60_000),
  );
  const rawHeight = (durationMinutes / 60) * ROW_HEIGHT - 4;
  const maxHeight = BODY_HEIGHT - top - 2;
  const height = Math.max(46, Math.min(rawHeight, maxHeight));
  const compact = height < 64;
  const roomy = height >= 96;
  const Icon = TYPE_ICON[event.type];

  return (
    <Link
      href={`/ordens/${event.workOrderId}`}
      className={cn(
        "absolute inset-x-1 overflow-hidden rounded-field border px-2 py-1 leading-tight transition-fast hover:shadow-e1",
        TONE[event.status],
        event.conflict && "ring-1 ring-danger",
      )}
      style={{ top, height }}
      title={`${event.customerName} · ${formatTime(event.startsAt)}–${formatTime(event.endsAt)} · OS-${String(event.orderNumber).padStart(4, "0")}`}
    >
      <span className="flex items-center gap-1 text-body font-semibold">
        <Icon className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span className="truncate">{shortName(event.customerName)}</span>
        <span className="sr-only"> · {event.customerName}</span>
        {event.displayStatus === "atrasada" ? (
          <AlertTriangle className="size-3 shrink-0 text-danger" aria-hidden="true" />
        ) : null}
        {event.conflict ? (
          <>
            <span className="size-1.5 shrink-0 rounded-pill bg-danger" aria-hidden="true" />
            <span className="sr-only">Conflito de horário com outro compromisso do responsável.</span>
          </>
        ) : null}
      </span>
      {!compact ? (
        <span className="mt-0.5 block truncate text-caption text-fg-soft">
          {event.serviceLabel}
        </span>
      ) : null}
      <span className="mt-0.5 block truncate text-caption text-fg-muted tabular">
        {formatTime(event.startsAt)}–{formatTime(event.endsAt)}
        {!roomy && event.assigneeName ? ` · ${event.assigneeName.split(" ")[0]}` : ""}
      </span>
      {roomy && event.assigneeName ? (
        <span className="mt-0.5 flex items-center gap-1 truncate text-caption text-fg-muted">
          <Users className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{event.assigneeName}</span>
        </span>
      ) : null}
    </Link>
  );
}

function overlaps(item: AgendaEvent, startHour: number, endHour: number) {
  const start = minutesFromStart(item.startsAt);
  const end = start + Math.round((new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime()) / 60_000);
  return start < (endHour - START_HOUR) * 60 && end > (startHour - START_HOUR) * 60;
}

export function WeekGrid({ days, todayKey }: { days: AgendaDay[]; todayKey: string }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-card border border-border bg-surface md:block">
        <div className="flex border-b border-border">
          <div className="w-14 shrink-0" aria-hidden="true" />
          {days.map((day) => {
            const isToday = day.key === todayKey;
            return (
              <div
                key={day.key}
                className={cn(
                  "min-w-0 flex-1 border-l border-border px-2 py-2.5 text-center",
                  day.weekend && "hidden 2xl:block",
                  isToday && "bg-accent-soft/40",
                )}
              >
                <p className={cn("text-body font-semibold", isToday ? "text-accent" : "text-fg")}>
                  <span className="capitalize">{shortWeekday(day.date)}</span>{" "}
                  <span className="tabular">{day.key.slice(8)}</span>
                </p>
                <p className="text-caption text-fg-muted">
                  <span aria-hidden="true">{day.items.length}</span>
                  <span className="sr-only">
                    {day.items.length} {day.items.length === 1 ? "compromisso" : "compromissos"}
                  </span>
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex">
          <div className="relative w-14 shrink-0" style={{ height: BODY_HEIGHT }}>
            {HOURS.map((hour, index) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-caption text-fg-muted tabular"
                style={{ top: index * ROW_HEIGHT }}
                aria-hidden="true"
              >
                {String(hour).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {days.map((day) => {
            const isToday = day.key === todayKey;
            const lunchBusy = day.items.some((item) => overlaps(item, 12, 13));
            return (
              <div
                key={day.key}
                className={cn(
                  "relative min-w-0 flex-1 border-l border-border",
                  day.weekend && "hidden 2xl:block",
                  isToday && "bg-accent-soft/20",
                )}
                style={{ height: BODY_HEIGHT }}
                aria-label={`${formatWeekday(day.date)}, ${formatDate(day.date)}`}
              >
                {HOURS.map((hour, index) => (
                  <span
                    key={hour}
                    className="pointer-events-none absolute inset-x-0 border-t border-border"
                    style={{ top: index * ROW_HEIGHT }}
                    aria-hidden="true"
                  />
                ))}

                {!day.weekend && !lunchBusy ? (
                  <div
                    className="absolute inset-x-1 overflow-hidden rounded-field border border-dashed border-border bg-surface-sunken px-2 py-1"
                    style={{ top: 4 * ROW_HEIGHT + 2, height: ROW_HEIGHT - 4 }}
                    aria-label="Almoço da equipe, das 12h às 13h"
                  >
                    <span className="flex items-center gap-1 text-caption font-semibold text-fg-soft">
                      <Utensils className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                      Almoço
                    </span>
                    <span className="block text-caption text-fg-muted tabular">12:00 – 13:00</span>
                  </div>
                ) : null}

                {day.items.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </div>
            );
          })}
        </div>
        <div className="h-3" aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-5 md:hidden">
        {days.map((day) => {
          const isToday = day.key === todayKey;
          return (
            <section key={day.key} aria-labelledby={`agenda-day-${day.key}`}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3
                  id={`agenda-day-${day.key}`}
                  className={cn("text-heading font-bold capitalize", isToday ? "text-accent" : "text-fg")}
                >
                  {formatWeekday(day.date)}
                  <span className="ml-1.5 text-body font-semibold text-fg-muted">{formatDayMonth(day.date)}</span>
                </h3>
                {isToday ? <span className="text-caption font-semibold text-accent">hoje</span> : null}
              </div>

              {day.items.length === 0 ? (
                <p className="rounded-card border border-dashed border-border px-3 py-3 text-caption text-fg-muted">
                  Sem compromissos neste dia.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {day.items.map((event) => {
                    const Icon = TYPE_ICON[event.type];
                    return (
                      <li key={event.id}>
                        <Link
                          href={`/ordens/${event.workOrderId}`}
                          className={cn(
                            "flex items-start gap-3 rounded-card border p-3 transition-fast hover:shadow-e1",
                            TONE[event.status],
                          )}
                        >
                          <span className="flex w-12 shrink-0 flex-col text-caption tabular">
                            <span className="text-body font-bold text-fg">{formatTime(event.startsAt)}</span>
                            <span className="text-fg-muted">{formatTime(event.endsAt)}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <Icon className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                              <span className="truncate text-body font-semibold text-fg">{event.customerName}</span>
                              {event.displayStatus === "atrasada" ? (
                                <span className="shrink-0 text-caption font-semibold text-danger">Atrasada</span>
                              ) : null}
                            </span>
                            <span className="mt-0.5 block truncate text-caption text-fg-soft">
                              {event.serviceLabel} · OS-{String(event.orderNumber).padStart(4, "0")}
                            </span>
                            {event.assigneeName ? (
                              <span className="mt-0.5 flex items-center gap-1 text-caption text-fg-muted">
                                <Users className="size-3" aria-hidden="true" />
                                {event.assigneeName}
                              </span>
                            ) : null}
                            {event.conflict ? (
                              <span className="mt-1 flex items-center gap-1 text-caption font-semibold text-danger">
                                <AlertTriangle className="size-3" aria-hidden="true" />
                                Conflito de horário
                              </span>
                            ) : null}
                          </span>
                          <ChevronRight className="mt-1 size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
