export const TIME_ZONE = "America/Sao_Paulo";
export const LOCALE = "pt-BR";

const brlFull = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlCompact = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Valores monetários são inteiros em centavos. Nunca float. */
export function formatBRL(cents: number, options: { compact?: boolean } = {}) {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const formatter = options.compact && safe % 100 === 0 ? brlCompact : brlFull;
  return formatter.format(safe / 100);
}

export function formatNumber(value: number, digits = 0) {
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** +7,5% / -3,2% */
export function formatVariation(current: number, previous: number) {
  if (previous <= 0) return null;
  const delta = ((current - previous) / previous) * 100;
  const rounded = Math.round(delta * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${formatNumber(rounded, 1)}%`;
}

function toDate(value: Date | string | number) {
  return value instanceof Date ? value : new Date(value);
}

export function formatDate(value: Date | string) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(date);
}

export function formatDayMonth(value: Date | string) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    day: "2-digit",
    month: "short",
    timeZone: TIME_ZONE,
  })
    .format(date)
    .replace(".", "");
}

export function formatWeekday(value: Date | string) {
  return new Intl.DateTimeFormat(LOCALE, { weekday: "long", timeZone: TIME_ZONE }).format(toDate(value));
}

export function formatTime(value: Date | string) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  }).format(date);
}

export function formatDateTime(value: Date | string) {
  return `${formatDate(value)} · ${formatTime(value)}`;
}

/** Chave de dia no fuso de São Paulo: YYYY-MM-DD */
export function dateKey(value: Date | string = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: TIME_ZONE,
  }).format(toDate(value));
}

/** Chave de mês no fuso de São Paulo: YYYY-MM */
export function monthKey(value: Date | string = new Date()) {
  return dateKey(value).slice(0, 7);
}

export function isToday(value: Date | string) {
  return dateKey(value) === dateKey(new Date());
}

export function isSameDay(a: Date | string, b: Date | string) {
  return dateKey(a) === dateKey(b);
}

export function addDays(value: Date | string, days: number) {
  const date = toDate(value);
  return new Date(date.getTime() + days * 86_400_000);
}

export function formatRelative(value: Date | string, now: Date = new Date()) {
  const date = toDate(value);
  const diffMs = now.getTime() - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (Math.abs(minutes) < 1) return "agora mesmo";
  if (Math.abs(minutes) < 60) return `há ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `há ${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return `há ${days} ${days === 1 ? "dia" : "dias"}`;
  return `em ${formatDate(date)}`;
}

export function greeting(now: Date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: TIME_ZONE }).format(now),
  );
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

/** Primeiro nome para saudações. */
export function firstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function initials(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : "";
  return `${first}${last}`.toUpperCase();
}
