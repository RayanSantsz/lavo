/**
 * Resolução do segredo de sessão com falha fechada.
 *
 * - Produção sem `AUTH_SECRET` → erro (nunca cai no segredo de desenvolvimento).
 * - Produção com segredo curto → erro. 32 caracteres é o piso, não a meta:
 *   use `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
 * - Desenvolvimento/teste sem segredo → fallback local explícito.
 */
export const DEV_FALLBACK_SECRET = "lavo-desenvolvimento-segredo-local-nao-use-em-producao";
export const MIN_PRODUCTION_SECRET_LENGTH = 32;

/** Valores de exemplo/documentação que nunca podem autenticar produção. */
const PLACEHOLDER_SECRETS = new Set([
  "troque-este-valor-em-producao-com-32-bytes-aleatorios",
  "changeme",
  "change-me",
  "secret",
  "segredo",
]);

export interface AuthSecretEnv {
  AUTH_SECRET?: string;
  NODE_ENV?: string;
}

export function resolveAuthSecret(env: AuthSecretEnv = process.env): Uint8Array {
  const production = env.NODE_ENV === "production";
  const secret = env.AUTH_SECRET?.trim();

  if (!secret) {
    if (production) {
      throw new Error(
        "AUTH_SECRET ausente. Defina um segredo aleatório de pelo menos 32 caracteres em produção.",
      );
    }
    return new TextEncoder().encode(DEV_FALLBACK_SECRET);
  }

  if (production && secret.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET tem ${secret.length} caracteres. Em produção, use pelo menos ${MIN_PRODUCTION_SECRET_LENGTH}.`,
    );
  }

  if (production && PLACEHOLDER_SECRETS.has(secret.toLowerCase())) {
    throw new Error("AUTH_SECRET ainda é o valor de exemplo. Gere um segredo aleatório real.");
  }

  return new TextEncoder().encode(secret);
}
