import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import type { Role } from "@/domain/entities";
import { can, type Action } from "@/domain/permissions";
import {
  SESSION_AUDIENCE,
  SESSION_COOKIE_NAME,
  SESSION_ISSUER,
} from "@/server/auth/constants";
import { resolveAuthSecret } from "@/server/auth/secret";

/**
 * Barreira otimista por rota (Next 16: `middleware` virou `proxy`).
 *
 * O RBAC de verdade continua nas server actions e nas consultas; aqui só se
 * evita que um papel sem permissão abra a tela e receba os dados renderizados
 * no HTML. O token carrega o papel; se o papel mudou no banco, a próxima
 * requisição de action já usa o papel real (getSessionUser). Ver SECURITY.md
 * para o risco residual de token antigo (até 7 dias).
 */
const ROUTE_RULES = [
  { prefix: "/financeiro", action: "finance:read" },
  { prefix: "/relatorios", action: "reports:read" },
  { prefix: "/configuracoes", action: "settings:read" },
  { prefix: "/assinatura", action: "billing:read" },
] as const satisfies ReadonlyArray<{ prefix: string; action: Action }>;

const VALID_ROLES: readonly Role[] = ["owner", "manager", "attendant", "technician"];

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (VALID_ROLES as readonly string[]).includes(value);
}

async function readRole(request: NextRequest): Promise<Role | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, resolveAuthSecret(), {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
    });
    return isRole(payload.role) ? payload.role : null;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const role = await readRole(request);

  // Visitante na raiz vê a landing; usuário autenticado vê o painel.
  if (pathname === "/") {
    if (!role) return NextResponse.rewrite(new URL("/site", request.url));
    return NextResponse.next();
  }

  if (!role) {
    return NextResponse.redirect(new URL("/entrar", request.url));
  }

  const rule = ROUTE_RULES.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
  );

  if (rule && !can(role, rule.action)) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

/**
 * Matcher estático: o Next não aceita um array computado em runtime e, quando
 * isso acontece, aplica o proxy a todas as rotas — inclusive /entrar, criando
 * um loop de redirecionamento. Liste apenas as áreas protegidas.
 */
export const config = {
  matcher: [
    "/",
    "/financeiro/:path*",
    "/relatorios/:path*",
    "/configuracoes/:path*",
    "/assinatura/:path*",
  ],
};
