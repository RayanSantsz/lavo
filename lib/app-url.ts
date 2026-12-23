/**
 * URL pública canônica do app para links enviados ao cliente (orçamento).
 * Nunca usa `Host`/`X-Forwarded-Proto` da requisição, que o cliente controla.
 */
export function publicAppUrl(envValue: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  const raw = (envValue ?? "").trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // valor inválido cai no default local abaixo
    }
  }
  return "http://localhost:3001";
}
