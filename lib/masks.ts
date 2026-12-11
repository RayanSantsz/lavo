export function onlyDigits(value: string) {
  return value.replace(/\D+/g, "");
}

export function formatPhoneBR(value: string) {
  const digits = onlyDigits(value).replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatCep(value: string) {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

export function formatDocument(value: string) {
  const digits = onlyDigits(value).slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return digits
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

/** Entrada de moeda: "1.234,56" ou dígitos → centavos. */
export function parseCurrencyToCents(input: string | number): number {
  if (typeof input === "number") return Math.round(input * 100);
  const trimmed = input.trim();
  if (!trimmed) return 0;
  const negative = trimmed.startsWith("-");
  const digits = onlyDigits(trimmed);
  if (!digits) return 0;
  const cents = Number.parseInt(digits, 10);
  return negative ? -cents : cents;
}

export function formatCurrencyInput(cents: number): string {
  const value = (Math.abs(cents) / 100).toFixed(2);
  const [int, dec] = value.split(".");
  const grouped = (int ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${cents < 0 ? "-" : ""}${grouped},${dec}`;
}

export function formatQuantidade(value: number) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(value);
}
