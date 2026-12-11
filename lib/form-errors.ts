import type { CustomerFormState } from "@/server/actions/customers";

/** Converte fieldErrors do server action em mensagens por campo. */
export function returnToFieldErrors(
  state: { fieldErrors?: Record<string, string[]>; error?: string } | CustomerFormState,
): Record<string, string> | null {
  if (!state.fieldErrors) return null;
  const entries = Object.entries(state.fieldErrors).filter(([, messages]) => messages.length > 0);
  if (entries.length === 0) return null;
  return Object.fromEntries(entries.map(([field, messages]) => [field, messages[0] ?? "Valor inválido."]));
}
