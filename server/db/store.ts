import "server-only";
import { cache as reactCache } from "react";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Client, type PoolClient } from "pg";
import type { DatabaseShape } from "@/domain/entities";
import { createSeedDatabase } from "@/server/db/seed";
import { normalizeDb } from "@/server/db/normalize";
import {
  resolveDbProvider,
  resolveRelationalFlags,
  type DbProvider,
} from "@/server/db/relational/config";
import {
  assertTenantId,
  relationalConfig,
  withRelationalClient,
} from "@/server/db/relational/client";
import {
  mutateTenantState,
  readTenantState,
  shadowApplyTenant,
} from "@/server/db/relational/writer";
import { changedTenantIds, tenantSlice } from "@/server/db/relational/shadow";
import { memoizeRequest } from "@/server/db/request-cache";
import { retryPoolConnect } from "@/server/db/pool-retry";

const DATA_DIR = process.env.LAVO_DATA_DIR
  ? path.resolve(process.env.LAVO_DATA_DIR)
  : path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "db.json");

const DATABASE_URL = process.env.DATABASE_URL;
const RELATIONAL_URL = process.env.LAVO_RELATIONAL_DATABASE_URL || DATABASE_URL;

/**
 * `file` é o default (teste/desenvolvimento). `postgres` mantém o documento
 * jsonb da fase 1.5. `relational` lê por snapshot e escreve por diff, atrás de
 * opt-in explícito; o default não muda.
 */
const PROVIDER: DbProvider = resolveDbProvider({
  requested: process.env.LAVO_DB_PROVIDER,
  nodeEnv: process.env.NODE_ENV,
  hasDatabaseUrl: Boolean(RELATIONAL_URL),
  allowTestDb: process.env.LAVO_TEST_DB === "1",
});

if (PROVIDER === "postgres" && !DATABASE_URL) {
  throw new Error("LAVO_DB_PROVIDER=postgres exige DATABASE_URL configurada.");
}

export function getDbProvider(): DbProvider {
  return PROVIDER;
}

const PG_SSL = process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false };

/**
 * O pooler do Supabase em modo sessão limita 15 clientes simultâneos, e uma
 * instância serverless congelada mantém conexões ociosas abertas. Por isso
 * cada operação abre uma conexão própria e encerra no finally, em vez de
 * manter um pool ocioso entre requisições (EMAXCONNSESSION em produção).
 */
async function connectPostgres(): Promise<Client> {
  return retryPoolConnect(async () => {
    const client = new Client({
      connectionString: DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      ssl: PG_SSL,
    });
    try {
      await client.connect();
      return client;
    } catch (error) {
      await client.end().catch(() => undefined);
      throw error;
    }
  });
}

let cache: DatabaseShape | null = null;
let cacheStamp = 0;
let queue: Promise<unknown> = Promise.resolve();
let pgSchemaReady = false;

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

/** mtime do arquivo: invalida o cache entre bundles/processos do mesmo runtime. */
async function fileStamp(): Promise<number> {
  try {
    return (await fs.stat(DB_PATH)).mtimeMs;
  } catch {
    return 0;
  }
}

async function writeAtomic(db: DatabaseShape) {
  await ensureDir();
  const tmp = path.join(DATA_DIR, `.db-${process.pid}-${Date.now()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmp, DB_PATH);
  cacheStamp = await fileStamp();
}

async function load(): Promise<DatabaseShape> {
  const stamp = await fileStamp();
  // O módulo pode estar duplicado em bundles diferentes (ação, rota, página).
  // Sem comparar o mtime, um logout gravado por um bundle não invalidava o
  // cache do outro e a API autenticava com sessionVersion velho.
  if (cache && stamp !== 0 && stamp <= cacheStamp) return cache;
  try {
    const raw = await fs.readFile(DB_PATH, "utf8");
    const parsed = JSON.parse(raw) as DatabaseShape;
    if (!parsed || !Array.isArray(parsed.tenants)) throw new Error("Banco inválido");
    if ((parsed.version ?? 1) < 2) throw new Error("Banco local em versão antiga");
    cache = normalizeDb(parsed);
    cacheStamp = await fileStamp();
    return cache;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "erro desconhecido";
    throw new Error(
      `Banco local ausente ou inválido em ${DB_PATH} (${detail}). Rode "npm run db:seed" para criar o fixture de desenvolvimento/QA ou configure LAVO_DB_PROVIDER=postgres.`,
      { cause: error },
    );
  }
}

/**
 * Depois do cutover, `lavo_app` não tem CREATE. O caminho antigo fazia DDL na
 * primeira conexão; agora só verifica. Quem cria a tabela é o migrator.
 */
async function ensurePostgresSchema(client: Client) {
  if (pgSchemaReady) return;
  const result = await client.query<{ name: string | null }>(
    "select to_regclass('public.lavo_state') as name",
  );
  if (!result.rows[0]?.name) {
    throw new Error(
      "Tabela lavo_state ausente. Aplique a migração/seed pelo migrator antes de iniciar.",
    );
  }
  pgSchemaReady = true;
}

async function readPostgres(): Promise<DatabaseShape> {
  if (process.env.LAVO_DB_TRACE === "1") console.log("[db-trace] postgres");
  const client = await connectPostgres();
  try {
    await ensurePostgresSchema(client);
    const result = await client.query<{ data: DatabaseShape }>(
      "select data from lavo_state where id = 'main'",
    );
    if (!result.rows[0]?.data) {
      throw new Error(
        "Registro lavo_state/main ausente no Supabase. Faça a carga inicial pelo migrator; o runtime não cria seed.",
      );
    }
    return normalizeDb(result.rows[0].data);
  } finally {
    await client.end().catch(() => undefined);
  }
}

interface ShadowSummary {
  tenants: number;
  upserts: number;
  removals: number;
  skipped: number;
  errors: string[];
}

async function runShadow(
  client: Client,
  before: DatabaseShape,
  after: DatabaseShape,
  nowIso: string,
): Promise<ShadowSummary | null> {
  const flags = resolveRelationalFlags({
    shadow: process.env.LAVO_RELATIONAL_SHADOW,
    strict: process.env.LAVO_RELATIONAL_STRICT,
    verify: process.env.LAVO_RELATIONAL_VERIFY,
  });
  if (!flags.shadow) return null;

  const tenantIds = changedTenantIds(before, after);
  if (tenantIds.length === 0) return { tenants: 0, upserts: 0, removals: 0, skipped: 0, errors: [] };

  const summary: ShadowSummary = {
    tenants: tenantIds.length,
    upserts: 0,
    removals: 0,
    skipped: 0,
    errors: [],
  };

  for (const tenantId of tenantIds) {
    // Tenant novo (signup em jsonb) não tem linha em `tenants`: o shadow não
    // pode inserir tenant (o grant é só UPDATE) e o import o traria no cutover.
    if (!before.tenants.some((tenant) => tenant.id === tenantId)) {
      summary.skipped += 1;
      continue;
    }
    try {
      const result = await shadowApplyTenant(
        // O shadow só usa `query`; o Client dedicado tem a mesma interface do PoolClient.
        client as unknown as PoolClient,
        tenantId,
        tenantSlice(before, tenantId),
        tenantSlice(after, tenantId),
        nowIso,
      );
      summary.upserts += result.upserts;
      summary.removals += result.removals;
      if (result.skipped) summary.skipped += 1;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "erro desconhecido";
      summary.errors.push(detail);
      console.error("[db:shadow] espelho relacional falhou", { detail });
      if (flags.strict) {
        throw new Error("Espelho relacional falhou em modo strict; transação revertida.", {
          cause: error,
        });
      }
    }
  }

  console.info("[db:shadow] diff aplicado", {
    tenants: summary.tenants,
    upserts: summary.upserts,
    removals: summary.removals,
    skipped: summary.skipped,
    errors: summary.errors.length,
  });

  return summary;
}

async function mutatePostgres<T>(mutator: (db: DatabaseShape) => T | Promise<T>): Promise<T> {
  const client = await connectPostgres();
  try {
    await client.query("begin");
    await ensurePostgresSchema(client);

    const current = await client.query<{ data: DatabaseShape }>(
      "select data from lavo_state where id = 'main' for update",
    );
    const raw = current.rows[0]?.data;
    if (!raw) {
      throw new Error(
        "Registro lavo_state/main ausente no Supabase. O runtime não cria seed; finalize a carga inicial antes.",
      );
    }
    const db: DatabaseShape = normalizeDb(raw);

    const before = structuredClone(db);
    const result = await mutator(db);
    await client.query("update lavo_state set data = $1, updated_at = now() where id = 'main'", [
      JSON.stringify(db),
    ]);

    await runShadow(client, before, db, new Date().toISOString());

    await client.query("commit");
    cache = null;
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/**
 * Leitura global. Em modo relacional é proibida: use `readDbForTenant`.
 *
 * `cache` do React memoiza por requisição no render dos Server Components:
 * layout + página + sessão compartilham a mesma leitura em vez de abrir 4–8
 * conexões e baixar o documento inteiro várias vezes. Fora do render (route
 * handlers, scripts, testes) o React executa a função sem memoizar.
 */
const readDbCached = reactCache(async (): Promise<DatabaseShape> => {
  return memoizeRequest("db:all", async () => {
    if (PROVIDER === "relational") {
      throw new Error(
        "readDb() sem tenant não é permitido com LAVO_DB_PROVIDER=relational. Use readDbForTenant().",
      );
    }
    return PROVIDER === "postgres" ? readPostgres() : load();
  });
});

export async function readDb(): Promise<DatabaseShape> {
  return readDbCached();
}

/**
 * Leitura com contexto explícito de tenant.
 *
 * - `relational`: `app_tenant_snapshot()` com `app.tenant_id` na transação,
 *   memoizado por tenant dentro da requisição.
 * - `file`/`postgres`: mantém o documento atual; o filtro por tenant continua
 *   explícito nas consultas (nada de cache de módulo).
 */
const readTenantCached = reactCache(async (tenantId: string): Promise<DatabaseShape> => {
  return memoizeRequest(`db:tenant:${tenantId}`, () => readTenantState(tenantId));
});

export async function readDbForTenant(tenantId: string): Promise<DatabaseShape> {
  assertTenantId(tenantId);
  if (PROVIDER === "relational") return readTenantCached(tenantId);
  return readDb();
}

/** Mutação global. Em modo relacional é proibida: use `mutateDbForTenant`. */
export async function mutateDb<T>(mutator: (db: DatabaseShape) => T | Promise<T>): Promise<T> {
  if (PROVIDER === "relational") {
    throw new Error(
      "mutateDb() sem tenant não é permitido com LAVO_DB_PROVIDER=relational. Use mutateDbForTenant().",
    );
  }
  if (PROVIDER === "postgres") return mutatePostgres(mutator);

  const run = queue.then(async () => {
    const db = await load();
    const result = await mutator(db);
    await writeAtomic(db);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Mutação com contexto explícito de tenant. No relacional, lê o espelho,
 * roda o mutator na visão ativa, aplica o diff e reescreve o espelho na mesma
 * transação.
 */
export async function mutateDbForTenant<T>(
  tenantId: string,
  mutator: (db: DatabaseShape) => T | Promise<T>,
): Promise<T> {
  assertTenantId(tenantId);
  if (PROVIDER === "relational") return mutateTenantState(tenantId, mutator);
  return mutateDb(mutator);
}

/**
 * Recria o fixture local de desenvolvimento/QA (provider file).
 * Só é chamado explicitamente (testes, script de seed e rota dev restrita);
 * o runtime nunca semeia sozinho e Postgres/Supabase não são apagados por aqui.
 */
export async function resetDb() {
  if (PROVIDER === "relational") {
    throw new Error("resetDb() não é permitido no provider relacional.");
  }
  if (PROVIDER === "postgres") {
    throw new Error(
      "resetDb() não é permitido no provider postgres. Use os scripts de manutenção aprovados.",
    );
  }
  const seeded = createSeedDatabase();
  await writeAtomic(seeded);
  cache = seeded;
  cacheStamp = await fileStamp();
}

export async function dbInfo() {
  if (PROVIDER === "relational") {
    const { schema } = relationalConfig();
    const info = await withRelationalClient(async (client) => {
      const result = await client.query<{ key: string; text: string | null }>(
        `select key, value #>> '{}' as text from "${schema}"."lavo_meta"
         where key in ('schema_version', 'seeded_at')`,
      );
      return new Map(result.rows.map((row) => [row.key, row.text]));
    });
    return {
      provider: PROVIDER,
      path: "relational:app_tenant_snapshot",
      seededAt: info.get("seeded_at") ?? "",
      version: Number(info.get("schema_version") ?? 0),
    };
  }

  const db = await readDb();
  return {
    provider: PROVIDER,
    path: PROVIDER === "postgres" ? "supabase:lavo_state/main" : DB_PATH,
    seededAt: db.seededAt,
    version: db.version,
  };
}

export function __resetCacheForTests() {
  cache = null;
}
