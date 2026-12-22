#!/usr/bin/env node
/**
 * Remove do `lavo_state` (Supabase/Postgres) os tenants sintéticos de seed/QA,
 * preservando qualquer tenant com usuário de e-mail real (ex.: conta do dono).
 *
 * - Dry-run por padrão; só altera com `--apply`.
 * - Rode `npm run db:backup` antes (gera cópia local em .data/backups).
 * - Não toca em uploads nem em outras tabelas.
 *
 * Uso:
 *   node scripts/clean-demo-data.mjs
 *   node scripts/clean-demo-data.mjs --apply
 */
import pg from "pg";
import { loadEnvFile } from "node:process";

for (const file of [".env.local", ".env"]) {
  try {
    loadEnvFile(file);
  } catch {
    // opcional
  }
}

const apply = process.argv.includes("--apply");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}

const SEED_TENANT_IDS = new Set(["tnt_nimbus", "tnt_higieniza"]);
const QA_EMAIL_DOMAIN = "@exemplo.com.br";

function isSyntheticTenant(tenant, users) {
  if (SEED_TENANT_IDS.has(tenant.id)) return true;
  const own = users.filter((user) => user.tenantId === tenant.id);
  if (own.length === 0) return /^Clima QA\b/i.test(tenant.name ?? "");
  return own.every((user) => String(user.email ?? "").toLowerCase().endsWith(QA_EMAIL_DOMAIN));
}

const pool = new pg.Pool({
  connectionString: url,
  max: 1,
  connectionTimeoutMillis: 15_000,
  ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
});

try {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const current = await client.query("select data from lavo_state where id = 'main' for update");
    const db = current.rows[0]?.data;
    if (!db || !Array.isArray(db.tenants)) {
      throw new Error("lavo_state/main ausente ou inválido.");
    }

    const users = db.users ?? [];
    const removed = db.tenants.filter((tenant) => isSyntheticTenant(tenant, users));
    const kept = db.tenants.filter((tenant) => !removed.includes(tenant));
    const removedIds = new Set(removed.map((tenant) => tenant.id));

    if (removed.length === 0) {
      console.log("Nenhum tenant sintético encontrado. Nada a fazer.");
      await client.query("rollback");
      process.exit(0);
    }

    console.log("Tenants preservados:", kept.map((t) => `${t.name} (${t.id})`).join(", ") || "(nenhum)");
    console.log("Tenants a remover:", removed.length);
    for (const tenant of removed) console.log(`  - ${tenant.name} (${tenant.id})`);

    const summary = {};
    const next = {};
    for (const [key, value] of Object.entries(db)) {
      if (!Array.isArray(value)) {
        next[key] = value;
        continue;
      }
      const before = value.length;
      const filtered = value.filter((entry) => {
        if (!entry || typeof entry !== "object") return true;
        if (typeof entry.tenantId === "string") return !removedIds.has(entry.tenantId);
        // A coleção `tenants` referencia o próprio tenant pelo campo `id`.
        if (key === "tenants" && typeof entry.id === "string") return !removedIds.has(entry.id);
        return true;
      });
      if (filtered.length !== before) summary[key] = before - filtered.length;
      next[key] = filtered;
    }
    console.log("Registros removidos:", JSON.stringify(summary));

    if (!apply) {
      console.log("DRY-RUN (nada foi gravado). Use --apply depois do backup para efetivar.");
      await client.query("rollback");
    } else {
      await client.query("update lavo_state set data = $1, updated_at = now() where id = 'main'", [
        JSON.stringify(next),
      ]);
      await client.query("commit");
      console.log("Aplicado com sucesso.");
    }
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Falha:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
