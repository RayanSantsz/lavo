import "server-only";
import { TIME_ZONE } from "@/lib/format";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Inputs de formulário vêm no horário de Brasília, não no fuso do servidor. */
const zoneFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallClock(value: Date): WallClock {
  const map = new Map<string, string>();
  for (const part of zoneFormatter.formatToParts(value)) {
    if (part.type !== "literal") map.set(part.type, part.value);
  }
  const read = (key: string) => Number(map.get(key) ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
  };
}

/** Diferença (ms) entre o horário de parede na zona e o UTC naquele instante. */
function zoneOffsetMs(instant: number): number {
  const wall = wallClock(new Date(instant));
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, 0, 0);
  const seconds = Number(zoneFormatter.formatToParts(new Date(instant)).find((p) => p.type === "second")?.value ?? "0");
  return asUtc + seconds * 1000 - instant;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
  );
}

/**
 * Converte um horário de parede de Brasília em instante UTC, validando data e
 * hora (31/02 e 25:00 viram null).
 */
function fromSaoPaulo(year: number, month: number, day: number, hour: number, minute: number): Date | null {
  if (![year, month, day, hour, minute].every((value) => Number.isFinite(value))) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  if (!isValidCalendarDate(year, month, day)) return null;

  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstPass = guess - zoneOffsetMs(guess);
  const secondPass = guess - zoneOffsetMs(firstPass);
  const resolved = new Date(secondPass);

  // Confere se o instante realmente cai no horário de parede pedido.
  const wall = wallClock(resolved);
  if (
    wall.year !== year ||
    wall.month !== month ||
    wall.day !== day ||
    wall.hour !== hour ||
    wall.minute !== minute
  ) {
    return null;
  }
  return resolved;
}

/** Converte "YYYY-MM-DD" em Date no horário informado (padrão: 18h de Brasília). */
export function parseDateOnly(value: string, hour = 18): Date | null {
  const match = DATE_ONLY.exec(value.trim());
  if (!match) return null;
  return fromSaoPaulo(Number(match[1]), Number(match[2]), Number(match[3]), hour, 0);
}

/** Converte "YYYY-MM-DDTHH:mm" (datetime-local) em Date de Brasília. */
export function parseLocalDateTime(value: string): Date | null {
  const match = DATE_TIME.exec(value.trim());
  if (!match) return null;
  return fromSaoPaulo(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]));
}

/** Prazo em ISO a partir de hoje, sempre às 18h de Brasília (padrão do seed). */
export function deadlineInDays(days: number, from: Date = new Date()): string {
  const target = new Date(from.getTime() + days * 86_400_000);
  const wall = wallClock(target);
  const at18 = fromSaoPaulo(wall.year, wall.month, wall.day, 18, 0);
  return (at18 ?? target).toISOString();
}

/** "YYYY-MM-DDTHH:mm" de Brasília para reenviar a um input datetime-local. */
export function toLocalDateTimeInput(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const wall = wallClock(date);
  const pad = (input: number) => String(input).padStart(2, "0");
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`;
}
