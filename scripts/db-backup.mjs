#!/usr/bin/env node
/**
 * Backup somente leitura da tabela `lavo_state` (ponte durável JSONB).
 *
 * Exporta a linha `main` cifrada (AES-256-GCM, cabeçalho LAVOJS1) para
 * `.data/backups/lavo-state-<timestamp>.json.enc`, confere que o arquivo
 * cifrado volta a ser JSON válido e imprime um resumo do conteúdo.
 * O texto claro nunca é gravado no disco. Nada é alterado no banco.
 *
 * A chave é a mesma do dump: D:/Lavo-backups/keys/lavo-backup.key
 * (ou LAVO_BACKUP_DIR/keys/lavo-backup.key).
 *
 * Uso:
 *   npm run db:backup
 */
import pg from "pg";
import { loadEnvFile } from "node:process";
import { mkdirSync, writeFileSync, readFileSync, renameSync, statSync, rmSync } from "node:fs";
import path from "node:path";
import {
  decryptJsonBackup,
  encryptJsonBackup,
  loadOrCreateBackupKey,
} from "./lib/backup-crypto.mjs";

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

const outDir = path.resolve(".data/backups");
mkdirSync(outDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outFile = path.join(outDir, `lavo-state-${stamp}.json.enc`);
const tmpFile = `${outFile}.tmp`;

const pool = new pg.Pool({
  connectionString: url,
  max: 1,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
});

try {
  const client = await pool.connect();
  try {
    const result = await client.query(
      "select data, updated_at from lavo_state where id = 'main'",
    );
    if (!result.rowCount) {
      console.error("lavo_state/main não existe — nada para exportar.");
      process.exitCode = 1;
    } else {
      const { data, updated_at } = result.rows[0];
      const plain = Buffer.from(JSON.stringify(data, null, 2), "utf8");
      // Valida antes de cifrar: backup de JSON inválido não serve.
      JSON.parse(plain.toString("utf8"));

      const key = loadOrCreateBackupKey();
      const encrypted = encryptJsonBackup(plain, key);
      writeFileSync(tmpFile, encrypted, { mode: 0o600 });
      renameSync(tmpFile, outFile);

      // Prova de restauração: decifra o arquivo gravado e relê o JSON.
      const roundTrip = decryptJsonBackup(readFileSync(outFile), key);
      const restored = JSON.parse(roundTrip.toString("utf8"));
      const size = statSync(outFile).size;
      const counts = {
        tenants: restored.tenants?.length ?? 0,
        users: restored.users?.length ?? 0,
        customers: restored.customers?.length ?? 0,
        sites: restored.sites?.length ?? 0,
        equipment: restored.equipment?.length ?? 0,
        quotes: restored.quotes?.length ?? 0,
        workOrders: restored.workOrders?.length ?? 0,
        contracts: restored.maintenanceContracts?.length ?? 0,
        payments: restored.payments?.length ?? 0,
        auditLogs: restored.auditLogs?.length ?? 0,
      };
      console.log("Backup cifrado OK (AES-256-GCM)");
      console.log("arquivo:", path.relative(process.cwd(), outFile));
      console.log("tamanho:", (size / 1024).toFixed(1), "KB");
      console.log("origem atualizada em:", new Date(updated_at).toISOString());
      console.log("conteúdo:", JSON.stringify(counts));
      console.log("restauração de leitura: JSON válido após decifrar");
    }
  } finally {
    client.release();
  }
} catch (error) {
  rmSync(tmpFile, { force: true });
  console.error("Falha no backup:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
