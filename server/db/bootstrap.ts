import "server-only";
import { randomUUID } from "node:crypto";
import type { Role } from "@/domain/entities";
import { getDbProvider, mutateDb, readDb } from "@/server/db/store";
import { withRelationalClient } from "@/server/db/relational/client";
import { relationalConfig } from "@/server/db/relational/client";

/**
 * Bootstrap fora da RLS. Em modo relacional usa SOMENTE as três funções
 * SECURITY DEFINER; nos modos file/postgres mantém o comportamento atual.
 */

export interface LoginLookup {
  id: string;
  tenantId: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  sessionVersion: number;
}

export class EmailAlreadyExistsError extends Error {
  constructor() {
    super("Já existe uma conta com este e-mail.");
    this.name = "EmailAlreadyExistsError";
  }
}

function quoteToken(token: unknown): string {
  const clean = typeof token === "string" ? token.trim() : "";
  if (!clean || clean.length > 128) return "";
  return clean;
}

export async function lookupLoginUser(email: string): Promise<LoginLookup | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 200) return null;

  if (getDbProvider() === "relational") {
    const { schema } = relationalConfig();
    return withRelationalClient(async (client) => {
      const result = await client.query<{
        id: string;
        tenant_id: string;
        role: Role;
        password_hash: string;
        active: boolean;
        session_version: number;
      }>(`select * from "${schema}"."app_login_lookup"($1)`, [normalized]);
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        tenantId: row.tenant_id,
        role: row.role,
        passwordHash: row.password_hash,
        active: row.active,
        sessionVersion: Number(row.session_version ?? 0),
      };
    });
  }

  const db = await readDb();
  const user = db.users.find((entry) => entry.email.toLowerCase() === normalized);
  if (!user) return null;
  return {
    id: user.id,
    tenantId: user.tenantId,
    role: user.role,
    passwordHash: user.passwordHash,
    active: user.active,
    sessionVersion: user.sessionVersion ?? 0,
  };
}

/** Resolve o tenant dono do token público. Nunca devolve o documento global. */
export async function resolveQuoteTenantByToken(token: string): Promise<string | null> {
  const clean = quoteToken(token);
  if (!clean) return null;

  if (getDbProvider() === "relational") {
    const { schema } = relationalConfig();
    return withRelationalClient(async (client) => {
      const result = await client.query<{ tenant_id: string | null }>(
        `select "${schema}"."app_quote_tenant_by_token"($1) as tenant_id`,
        [clean],
      );
      return result.rows[0]?.tenant_id ?? null;
    });
  }

  const db = await readDb();
  const quote = db.quotes.find(
    (entry) =>
      entry.publicToken === clean &&
      !(entry as { deletedAt?: string | null }).deletedAt,
  );
  return quote?.tenantId ?? null;
}

export interface SignupInput {
  company: string;
  document?: string;
  phone: string;
  name: string;
  email: string;
  passwordHash: string;
}

export interface SignupResult {
  tenantId: string;
  userId: string;
}

export async function signUpTenant(input: SignupInput): Promise<SignupResult> {
  const tenantId = `tnt_${randomUUID()}`;
  const userId = `usr_${randomUUID()}`;
  const subscriptionId = `sub_${randomUUID()}`;
  const auditId = randomUUID();
  const email = input.email.toLowerCase();
  const now = new Date().toISOString();

  if (getDbProvider() === "relational") {
    const { schema } = relationalConfig();
    try {
      await withRelationalClient(async (client) => {
        await client.query(
          `select "${schema}"."app_signup"($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            tenantId,
            userId,
            subscriptionId,
            auditId,
            input.company,
            input.document ?? "",
            input.phone,
            input.name,
            email,
            input.passwordHash,
          ],
        );
      });
    } catch (error) {
      const pgError = error as { code?: string; message?: string };
      if (pgError.code === "23505" && (pgError.message ?? "").includes("email_exists")) {
        throw new EmailAlreadyExistsError();
      }
      throw error;
    }
    return { tenantId, userId };
  }

  let duplicate = false;
  await mutateDb((db) => {
    if (db.users.some((entry) => entry.email.toLowerCase() === email)) {
      duplicate = true;
      return;
    }
    db.tenants.push({
      id: tenantId,
      name: input.company,
      document: "",
      phone: input.phone,
      email,
      plan: "essencial",
      segments: [],
      onboardingCompleted: false,
      createdAt: now,
    });
    db.users.push({
      id: userId,
      tenantId,
      name: input.name,
      email,
      phone: input.phone,
      role: "owner",
      passwordHash: input.passwordHash,
      active: true,
      createdAt: now,
    });
    db.subscriptions.push({
      id: subscriptionId,
      tenantId,
      plan: "essencial",
      status: "trial",
      cycleStart: now,
      cycleEnd: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      provider: "manual",
      invoices: [],
    });
    db.auditLogs.push({
      id: auditId,
      tenantId,
      actorId: userId,
      action: "tenant.created",
      entity: "Tenant",
      entityId: tenantId,
      after: { company: input.company, consent: true },
      createdAt: now,
    });
  });

  if (duplicate) throw new EmailAlreadyExistsError();
  return { tenantId, userId };
}
