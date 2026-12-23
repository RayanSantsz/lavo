/**
 * Cabeçalhos de segurança da aplicação. Ficam fora do next.config para serem
 * testáveis sem subir servidor.
 *
 * CSP com `unsafe-inline` em script é necessária para o bootstrap do Next sem
 * nonce. `unsafe-eval` só entra em desenvolvimento (React Refresh); em produção
 * ela amplia muito o impacto de qualquer injeção.
 */
export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeaderOptions {
  production: boolean;
}

export function buildSecurityHeaders({ production }: SecurityHeaderOptions): SecurityHeader[] {
  const scriptSrc = production
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  const csp = [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://viacep.com.br https://brasilapi.com.br",
    "frame-ancestors 'none'",
    // O mapa do Google Maps é um iframe; o resto continua bloqueado.
    "frame-src 'self' https://www.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self'",
    ...(production ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    // Browsers ignoram HSTS em HTTP; em produção ele fecha o downgrade para HTTP.
    { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    { key: "Content-Security-Policy", value: csp },
  ];
}
