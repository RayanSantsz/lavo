import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import type { DatabaseShape } from "@/domain/entities";
import { createSeedDatabase } from "@/server/db/seed";

const DATA_DIR = process.env.LAVO_DATA_DIR
  ? path.resolve(process.env.LAVO_DATA_DIR)
  : path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "db.json");

/**
 * Fase 1.5: além do arquivo local, o mesmo documento pode viver no Postgres
 * (Supabase) para dar durabilidade real sem reescrever todos os contratos de
 * `queries.ts`. O schema relacional/RLS continua sendo o alvo da fase 2.
 */
const PROVIDER =
  process.env.LAVO_DB_PROVIDER === "postgres" && process.env.NODE_ENV !== "test"
    ? "postgres"
    : "file";
const DATABASE_URL = process.env.DATABASE_URL;

if (PROVIDER === "postgres" && !DATABASE_URL) {
  throw new Error("LAVO_DB_PROVIDER=postgres exige DATABASE_URL configurada.");
}

const pool =
  PROVIDER === "postgres"
    ? new Pool({
        connectionString: DATABASE_URL,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
      })
    : null;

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
    // Fase 1.1: o seed ganhou climatização e contratos. Em demonstração,
    // recria a base antiga em vez de exibir equipamentos vazios.
    if ((parsed.version ?? 1) < 2) {
      const seeded = createSeedDatabase();
      cache = seeded;
      await writeAtomic(seeded);
      return seeded;
    }
    cache = normalizeDb(parsed);
    cacheStamp = await fileStamp();
    return cache;
  } catch {
    const seeded = createSeedDatabase();
    cache = seeded;
    await writeAtomic(seeded);
    return seeded;
  }
}

/** Compatibilidade com bancos da fase anterior (sem equipamentos/contratos). */
function normalizeDb(db: DatabaseShape): DatabaseShape {
  db.sites ??= [];
  db.equipment ??= [];
  db.maintenanceContracts ??= [];
  db.maintenanceContractEquipment ??= [];
  db.maintenanceVisits ??= [];
  db.contractInvoices ??= [];

  for (const tenant of db.tenants) {
    tenant.segments ??= ["estofados"];
    tenant.onboardingCompleted ??= true;
  }

  for (const customer of db.customers) {
    if (!customer.address) continue;
    const existing = db.sites.find(
      (site) =>
        site.tenantId === customer.tenantId &&
        site.customerId === customer.id &&
        site.isPrimary &&
        !site.deletedAt,
    );
    if (existing) continue;
    const duplicateId = db.sites.some((site) => site.id === `site_${customer.id}`);
    db.sites.push({
      id: duplicateId ? `site_${customer.id}_${db.sites.length}` : `site_${customer.id}`,
      tenantId: customer.tenantId,
      customerId: customer.id,
      label: "Endereço principal",
      address: { ...customer.address },
      isPrimary: true,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    });
  }

  return db;
}

async function ensurePostgresSchema(client: PoolClient) {
  if (pgSchemaReady) return;
  await client.query(`
    create table if not exists lavo_state (
      id text primary key,
      data jsonb not null,
      updated_at timestamptz not null default now()
    )
  `);
  // A tabela é acessada apenas pelo servidor via DATABASE_URL. Bloqueia o
  // PostgREST/anon do Supabase, que não deve ler o documento da operação.
  await client.query("alter table lavo_state enable row level security");
  await client.query(`
    do $$
    begin
      if exists (select 1 from pg_roles where rolname = 'anon') then
        execute 'revoke all on table lavo_state from anon';
      end if;
      if exists (select 1 from pg_roles where rolname = 'authenticated') then
        execute 'revoke all on table lavo_state from authenticated';
      end if;
    end $$;
  `);
  pgSchemaReady = true;
}

async function readPostgres(): Promise<DatabaseShape> {
  if (!pool) throw new Error("Postgres não configurado.");
  const client = await pool.connect();
  try {
    await ensurePostgresSchema(client);
    const result = await client.query<{ data: DatabaseShape }>(
      "select data from lavo_state where id = 'main'",
    );
    if (result.rows[0]?.data) {
      return normalizeDb(result.rows[0].data);
    }

    const seeded = createSeedDatabase();
    const inserted = await client.query(
      "insert into lavo_state (id, data) values ('main', $1) on conflict (id) do nothing returning id",
      [JSON.stringify(seeded)],
    );
    if (inserted.rowCount === 0) {
      const current = await client.query<{ data: DatabaseShape }>(
        "select data from lavo_state where id = 'main'",
      );
      if (current.rows[0]?.data) return normalizeDb(current.rows[0].data);
    }
    return seeded;
  } finally {
    client.release();
  }
}

async function mutatePostgres<T>(mutator: (db: DatabaseShape) => T | Promise<T>): Promise<T> {
  if (!pool) throw new Error("Postgres não configurado.");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await ensurePostgresSchema(client);

    let db: DatabaseShape;
    const current = await client.query<{ data: DatabaseShape }>(
      "select data from lavo_state where id = 'main' for update",
    );
    if (current.rows[0]?.data) {
      db = normalizeDb(current.rows[0].data);
    } else {
      const seeded = createSeedDatabase();
      await client.query(
        "insert into lavo_state (id, data) values ('main', $1) on conflict (id) do nothing",
        [JSON.stringify(seeded)],
      );
      const locked = await client.query<{ data: DatabaseShape }>(
        "select data from lavo_state where id = 'main' for update",
      );
      db = locked.rows[0]?.data ? normalizeDb(locked.rows[0].data) : seeded;
    }

    const result = await mutator(db);
    await client.query("update lavo_state set data = $1, updated_at = now() where id = 'main'", [
      JSON.stringify(db),
    ]);
    await client.query("commit");
    cache = null;
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Leitura consistente. Nunca exponha o objeto fora do servidor. */
export async function readDb(): Promise<DatabaseShape> {
  return PROVIDER === "postgres" ? readPostgres() : load();
}

/**
 * Mutação serializada com escrita atômica. Cada operação enxerga o estado
 * mais recente da fila (arquivo) ou a linha travada (Postgres).
 */
export async function mutateDb<T>(mutator: (db: DatabaseShape) => T | Promise<T>): Promise<T> {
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

/** Usado por testes e scripts de reset. */
export async function resetDb() {
  cache = null;
  cacheStamp = 0;
  if (PROVIDER === "postgres" && pool) {
    const client = await pool.connect();
    try {
      await client.query("delete from lavo_state where id = 'main'");
    } finally {
      client.release();
    }
    return;
  }
  await fs.rm(DB_PATH, { force: true });
}

export async function dbInfo() {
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
