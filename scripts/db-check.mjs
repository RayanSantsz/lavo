#!/usr/bin/env node
/**
 * Verifica a conexão com o Postgres/Supabase e a tabela da ponte durável.
 * Uso:
 *   $env:LAVO_DB_PROVIDER="postgres"; $env:DATABASE_URL="postgresql://..."; npm run db:check
 * ou:
 *   node --env-file=.env.local scripts/db-check.mjs
 */
import pg from "pg";
import { loadEnvFile } from "node:process";

for (const file of [".env.local", ".env"]) {
  try {
    loadEnvFile(file);
  } catch {
    // arquivo opcional
  }
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL ausente. Configure a string do Supabase/Postgres.");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: url,
  max: 1,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
});

try {
  const client = await pool.connect();
  try {
    const version = await client.query("select version() as version, current_database() as database");
    // Somente leitura: a criação da tabela é responsabilidade do migrator.
    const table = await client.query("select to_regclass('public.lavo_state') as name");
    const state = table.rows[0]?.name
      ? await client.query("select id, updated_at from lavo_state where id = 'main'")
      : { rowCount: 0, rows: [] };
    console.log("Postgres OK");
    console.log("database:", version.rows[0]?.database);
    console.log("server:", String(version.rows[0]?.version).split(",")[0]);
    console.log(
      "lavo_state:",
      table.rows[0]?.name
        ? state.rowCount
          ? `main existe (${state.rows[0].updated_at.toISOString()})`
          : "tabela existe, main ausente"
        : "tabela ausente (aplique a migração pelo migrator)",
    );
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Falha ao conectar:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
