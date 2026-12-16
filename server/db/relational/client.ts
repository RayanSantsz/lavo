import "server-only";
import { Pool, type PoolClient } from "pg";
import {
  relationalConfigFromEnv,
  type RelationalConfig,
} from "@/server/db/relational/config";

const TENANT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function assertTenantId(value: unknown): string {
  if (typeof value !== "string" || !TENANT_PATTERN.test(value)) {
    throw new Error("tenantId inválido: esperado texto de 1 a 64 caracteres [A-Za-z0-9_-].");
  }
  return value;
}

let cachedConfig: RelationalConfig | null = null;
let cachedPool: Pool | null = null;
let rlsRoleChecked = false;

export function relationalConfig(): RelationalConfig {
  cachedConfig ??= relationalConfigFromEnv();
  return cachedConfig;
}

export function relationalPool(): Pool {
  if (cachedPool) return cachedPool;
  const config = relationalConfig();
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: config.max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: config.ssl,
  });
  // Um erro em cliente ocioso não pode derrubar o processo.
  pool.on("error", (error) => {
    console.error("[db:relational:pool]", error.message);
  });
  cachedPool = pool;
  return pool;
}

async function setLocalRole(client: PoolClient) {
  const role = relationalConfig().role;
  if (!role) return;
  // `role` já passou por allowlist em config.ts. SET LOCAL morre no commit.
  await client.query(`set local role "${role}"`);
}

/**
 * Guarda opcional de boot (LAVO_REQUIRE_RLS_ROLE=1): o runtime não pode ser
 * superuser/bypass nem operar com row_security desligado. É uma leitura, nunca
 * DDL, e roda uma vez por processo depois do SET ROLE.
 */
async function assertRlsRole(client: PoolClient) {
  if (process.env.LAVO_REQUIRE_RLS_ROLE !== "1" || rlsRoleChecked) return;
  const result = await client.query<{
    current_user: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
    row_security: string;
  }>(
    `select current_user,
            r.rolsuper,
            r.rolbypassrls,
            current_setting('row_security') as row_security
     from pg_roles r
     where r.rolname = current_user`,
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error("Não foi possível verificar a role de RLS (pg_roles).");
  }
  if (
    row.current_user !== "lavo_app" ||
    row.rolsuper ||
    row.rolbypassrls ||
    row.row_security !== "on"
  ) {
    throw new Error(
      "LAVO_REQUIRE_RLS_ROLE=1 exige current_user=lavo_app sem superuser/bypass e row_security=on.",
    );
  }
  rlsRoleChecked = true;
}

export async function setTenantContext(client: PoolClient, tenantId: string) {
  assertTenantId(tenantId);
  await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
}

/**
 * Transação sem tenant (bootstrap de login/signup/token). As funções
 * SECURITY DEFINER são a única porta fora da RLS; o resto do runtime usa
 * `withTenant`.
 */
export async function withRelationalClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await relationalPool().connect();
  try {
    await client.query("begin");
    // SET LOCAL: morre no commit e é seguro no pooler de transação. Uma única
    // ida ao banco para os quatro parâmetros.
    await client.query(
      `select set_config('statement_timeout', '15s', true),
              set_config('lock_timeout', '3s', true),
              set_config('idle_in_transaction_session_timeout', '10s', true),
              set_config('search_path', 'pg_catalog, public', true),
              set_config('application_name', $1, true)`,
      [relationalConfig().applicationName],
    );
    await setLocalRole(client);
    await assertRlsRole(client);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Abre uma transação com `app.tenant_id` local. A GUC é transaction-local:
 * no pooler, nunca vaza para a próxima requisição.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const id = assertTenantId(tenantId);
  return withRelationalClient(async (client) => {
    await setTenantContext(client, id);
    return fn(client);
  });
}

/** Fecha o pool (testes/scripts). O runtime normalmente mantém até o processo sair. */
export async function closeRelationalPool() {
  if (!cachedPool) return;
  await cachedPool.end().catch(() => undefined);
  cachedPool = null;
}
