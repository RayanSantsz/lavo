/**
 * Log estruturado e alerta de erro de servidor, sem PII.
 * Usado por `instrumentation.ts` (onRequestError).
 */
export interface RequestLike {
  path: string;
  method: string;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ErrorContextLike {
  routerKind: string;
  routePath: string;
  routeType: string;
  renderSource?: string;
  revalidateReason?: string;
}

/**
 * Redige tokens públicos antes de qualquer log ou webhook: `/orcamento/<token>`
 * é segredo bearer e não pode aparecer em log de erro nem alerta.
 */
export function requestPathname(path: string): string {
  try {
    const { pathname } = new URL(path, "http://lavo.local");
    if (pathname === "/orcamento" || pathname.startsWith("/orcamento/")) {
      const rest = pathname.split("/").slice(3).join("/");
      return rest ? `/orcamento/[token]/${rest}` : "/orcamento/[token]";
    }
    return pathname;
  } catch {
    return "/";
  }
}

export function buildErrorLog(input: {
  error: unknown;
  request: RequestLike;
  context: ErrorContextLike;
  at?: Date;
}): Record<string, unknown> {
  const { error, request, context } = input;
  const isObject = typeof error === "object" && error !== null;
  const name = error instanceof Error ? error.name : typeof error;
  const digest = isObject && "digest" in error ? String((error as { digest: unknown }).digest) : undefined;
  const code = isObject && "code" in error ? String((error as { code: unknown }).code) : undefined;
  return {
    level: "error",
    event: "request_error",
    timestamp: (input.at ?? new Date()).toISOString(),
    method: request.method,
    path: requestPathname(request.path),
    routePath: context.routePath,
    routeType: context.routeType,
    routerKind: context.routerKind,
    ...(context.renderSource ? { renderSource: context.renderSource } : {}),
    ...(context.revalidateReason ? { revalidateReason: context.revalidateReason } : {}),
    errorName: name,
    ...(digest ? { digest } : {}),
    ...(code ? { code } : {}),
  };
}

/** Envia o alerta para o webhook configurado. Nunca lança; sem URL é no-op. */
export async function notifyAlert(payload: Record<string, unknown>): Promise<boolean> {
  const url = process.env.LAVO_ALERT_WEBHOOK_URL;
  if (!url) return false;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: "lavo", ...payload }),
      signal: AbortSignal.timeout(2500),
    });
    return response.ok;
  } catch {
    return false;
  }
}
