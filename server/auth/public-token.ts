/**
 * Token público de orçamento: segredo bearer, não identificador enumerável.
 * Só aceita o alfabeto base64url e um tamanho mínimo que o gerador atual produz
 * (24 bytes = 32 caracteres). O teto evita payload gigante virar busca/CPU.
 */
const PUBLIC_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function normalizePublicToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return PUBLIC_TOKEN_PATTERN.test(clean) ? clean : null;
}
