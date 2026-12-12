import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { DatabaseShape } from "@/domain/entities";
import { createSeedDatabase } from "@/server/db/seed";

const DATA_DIR = process.env.LAVO_DATA_DIR
  ? path.resolve(process.env.LAVO_DATA_DIR)
  : path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "db.json");

let cache: DatabaseShape | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function writeAtomic(db: DatabaseShape) {
  await ensureDir();
  const tmp = path.join(DATA_DIR, `.db-${process.pid}-${Date.now()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmp, DB_PATH);
}

async function load(): Promise<DatabaseShape> {
  if (cache) return cache;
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
  }

  if (db.sites.length === 0) {
    for (const customer of db.customers) {
      if (!customer.address) continue;
      db.sites.push({
        id: `site_${customer.id}`,
        tenantId: customer.tenantId,
        customerId: customer.id,
        label: "Endereço principal",
        address: { ...customer.address },
        isPrimary: true,
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
      });
    }
  }

  return db;
}

/** Leitura consistente. Nunca exponha o objeto fora do servidor. */
export async function readDb(): Promise<DatabaseShape> {
  return load();
}

/**
 * Mutação serializada com escrita atômica. Cada operação enxerga o estado
 * mais recente da fila.
 */
export async function mutateDb<T>(mutator: (db: DatabaseShape) => T | Promise<T>): Promise<T> {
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
  await fs.rm(DB_PATH, { force: true });
}

export async function dbInfo() {
  const db = await readDb();
  return { path: DB_PATH, seededAt: db.seededAt, version: db.version };
}

export function __resetCacheForTests() {
  cache = null;
}
