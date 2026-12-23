/**
 * URL pública canônica do app para links enviados ao cliente (orçamento).
 * Nunca usa `Host`/`X-Forwarded-Proto` da requisição, que o cliente controla.
 * Preserva o domínio como foi configurado (inclusive IDN, ex.: https://lavô.com).
 */
export function publicAppUrl(envValue: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  const raw = (envValue ?? "").trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") {
        const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(raw)?.[1];
        if (authority) {
          try {
            const candidate = new URL(`${url.protocol}//${authority}`);
            if (candidate.host === url.host) return `${url.protocol}//${authority}`;
          } catch {
            /* usa a origem normalizada abaixo */
          }
        }
        return url.origin;
      }
    } catch {
      // valor inválido cai no default local abaixo
    }
  }
  return "http://localhost:3001";
}
