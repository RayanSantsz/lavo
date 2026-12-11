import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import type { Role, SessionUser } from "@/domain/entities";
import { readDb } from "@/server/db/store";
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
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ tenantId: user.tenantId, role: user.role })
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
    return { sub: payload.sub, tenantId: payload.tenantId, role: payload.role };
  } catch {
    return null;
  }
}

/** Sessão do usuário, validada contra o banco a cada requisição. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const db = await readDb();
  const user = db.users.find((entry) => entry.id === session.sub && entry.active);
  if (!user || user.tenantId !== session.tenantId) return null;
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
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
