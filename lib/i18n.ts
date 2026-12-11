export { messages } from "@/messages/pt-BR";

/** Interpolação simples: t("Olá, {nome}", { nome: "Ana" }). */
export function t(template: string, params: Record<string, string | number> = {}) {
  return Object.entries(params).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

export function pluralize(count: number, singular: string, plural: string) {
  return count === 1 ? singular : plural;
}
