import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import type { Role, SessionUser } from "@/domain/entities";
import { readDbForTenant } from "@/server/db/store";
import { TenantSnapshotError } from "@/server/db/relational/writer";
import {
  SESSION_AUDIENCE,
  SESSION_COOKIE_NAME,
  SESSION_ISSUER,
  SESSION_MAX_AGE_SECONDS,
} from "@/server/auth/constants";
import { resolveAuthSecret } from "@/server/auth/secret";

const ROLES: readonly Role[] = ["owner", "manager", "attendant", "technician"];

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

interface SessionPayload {
  sub: string;
  tenantId: string;
  role: Role;
  sv: number;
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ tenantId: user.tenantId, role: user.role, sv: user.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(resolveAuthSecret());

  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function destroySession() {
  const store = await cookies();
  // `delete` sozinho nem sempre emite Set-Cookie em server action com redirect;
  // o set explícito com maxAge 0 garante a remoção no navegador.
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  store.delete(SESSION_COOKIE_NAME);
}

async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, resolveAuthSecret(), {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
    });
    if (!payload.sub || typeof payload.tenantId !== "string" || !isRole(payload.role)) return null;
    const sv = typeof payload.sv === "number" ? payload.sv : 0;
    return { sub: payload.sub, tenantId: payload.tenantId, role: payload.role, sv };
  } catch {
    return null;
  }
}

/** Sessão do usuário, validada contra o banco a cada requisição. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await readSession();
  if (!session) return null;
  let db;
  try {
    db = await readDbForTenant(session.tenantId);
  } catch (error) {
    // Token assinado para tenant removido/inexistente: sessão inválida, não 500.
    if (error instanceof TenantSnapshotError) return null;
    throw error;
  }
  const user = db.users.find((entry) => entry.id === session.sub && entry.active);
  if (!user || user.tenantId !== session.tenantId) return null;
  // Logout e troca de senha incrementam a versão e derrubam tokens antigos.
  if ((user.sessionVersion ?? 0) !== session.sv) return null;
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion ?? 0,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/entrar");
  return user;
}

export async function requireActionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Sessão expirada. Entre novamente.");
  return user;
}
