#!/usr/bin/env node
/**
 * Expurgo LGPD (retenção): pseudonimiza clientes com soft delete há mais de
 * 30 dias, remove locais/fotos/notas e expurga auditoria vencida (2 anos; 5
 * para financeiro). Por padrão roda em DRY-RUN.
 *
 * Uso:
 *   node scripts/lgpd-expurgo.mjs                  # dry-run no banco atual
 *   node scripts/lgpd-expurgo.mjs --apply          # aplica no banco atual
 *   node scripts/lgpd-expurgo.mjs --file backup.json --apply
 *   node scripts/lgpd-expurgo.mjs --now 2027-01-15T00:00:00Z
 *
 * Banco atual:
 *   LAVO_DB_PROVIDER=postgres + DATABASE_URL (lavo_state) ou arquivo em .data.
 *   Também apaga os arquivos das fotos removidas em storage/uploads (com guarda
 *   de caminho).
 */
import pg from "pg";
import { loadEnvFile } from "node:process";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  encryptJsonBackup,
  isEncryptedJsonBackup,
  loadBackupKey,
} from "./lib/backup-crypto.mjs";
import { loadDatabaseFile } from "./import-jsonb.mjs";

for (const file of [".env.local", ".env"]) {
  try {
    loadEnvFile(file);
  } catch {
    // opcional
  }
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const fileArg = args.includes("--file") ? args[args.indexOf("--file") + 1] : undefined;
const nowArg = args.includes("--now") ? args[args.indexOf("--now") + 1] : undefined;
const now = nowArg ? new Date(nowArg) : new Date();
if (Number.isNaN(now.getTime())) {
  console.error("Data inválida em --now.");
  process.exit(1);
}

const { applyLgpdRetention } = await import("../server/services/lgpd-retention.ts");

async function removePhotoFiles(keys) {
  const root = process.env.LAVO_UPLOAD_DIR
    ? path.resolve(process.env.LAVO_UPLOAD_DIR)
    : path.join(process.cwd(), "storage", "uploads");
  let removed = 0;
  for (const key of keys) {
    const cleaned = String(key).replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleaned || cleaned.includes("..")) continue;
    const target = path.resolve(root, cleaned);
    if (!target.startsWith(root + path.sep)) continue;
    try {
      await fs.unlink(target);
      removed += 1;
    } catch {
      // arquivo pode não existir (upload efêmero / seed)
    }
  }
  return removed;
}

if (process.env.LAVO_DB_PROVIDER === "relational" && !fileArg) {
  console.error(
    "Expurgo LGPD no banco ativo ainda não é suportado no provider relacional: as tabelas normalizadas exigem uma rotina própria por tenant. Nada foi alterado.",
  );
  process.exit(1);
}

let report;
let target = "";
// Só o banco ativo (Postgres ou .data/db.json) pode apagar arquivos de upload.
// `--file backup.json --apply` altera apenas a cópia de backup.
let removeUploads = false;

if (fileArg) {
  const resolvedFile = path.resolve(fileArg);
  const payload = await fs.readFile(resolvedFile);
  const encrypted = isEncryptedJsonBackup(payload);
  const raw = loadDatabaseFile(resolvedFile).database;
  report = applyLgpdRetention(raw, now);
  target = `arquivo ${path.relative(process.cwd(), resolvedFile)}${apply ? " (gravando)" : " (dry-run)"}`;
  if (apply && report.anonymizedCustomers.length + report.purgedAudit + report.scrubbedAudit > 0) {
    const json = JSON.stringify(raw, null, 2);
    await fs.writeFile(
      resolvedFile,
      encrypted ? encryptJsonBackup(Buffer.from(json, "utf8"), loadBackupKey()) : json,
      "utf8",
    );
  }
} else if (process.env.LAVO_DB_PROVIDER === "postgres" && process.env.DATABASE_URL) {
  removeUploads = true;
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 10_000,
    ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const current = await client.query("select data from lavo_state where id = 'main' for update");
    if (!current.rows[0]?.data) {
      await client.query("rollback");
      throw new Error("lavo_state/main não encontrado.");
    }
    const db = current.rows[0].data;
    report = applyLgpdRetention(db, now);
    target = `postgres ${current.rows[0] ? "lavo_state/main" : ""}${apply ? " (gravando)" : " (dry-run)"}`;
    if (apply) {
      const changed =
        report.anonymizedCustomers.length +
        report.purgedAudit +
        report.scrubbedAudit +
        report.removedSites +
        report.clearedOrders +
        report.clearedQuotes +
        report.clearedAppointments +
        report.removedPhotos.length >
        0;
      if (changed) {
        await client.query("update lavo_state set data = $1, updated_at = now() where id = 'main'", [
          JSON.stringify(db),
        ]);
      }
      await client.query("commit");
    } else {
      await client.query("rollback");
    }
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
} else {
  removeUploads = true;
  const dataDir = process.env.LAVO_DATA_DIR
    ? path.resolve(process.env.LAVO_DATA_DIR)
    : path.join(process.cwd(), ".data");
  const dbPath = path.join(dataDir, "db.json");
  const db = JSON.parse(await fs.readFile(dbPath, "utf8"));
  report = applyLgpdRetention(db, now);
  target = `${path.relative(process.cwd(), dbPath)}${apply ? " (gravando)" : " (dry-run)"}`;
  if (apply) {
    const tmp = path.join(dataDir, `.db-expurgo-${process.pid}.tmp`);
    await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
    await fs.rename(tmp, dbPath);
  }
}

const removedFiles = apply && removeUploads ? await removePhotoFiles(report.removedPhotos) : 0;
console.log(
  JSON.stringify(
    {
      target,
      mode: apply ? "apply" : "dry-run",
      uploadFilesRemoval: apply && removeUploads ? "enabled" : "skipped",
      now: now.toISOString(),
      anonymizedCustomers: report.anonymizedCustomers.length,
      removedSites: report.removedSites,
      clearedOrders: report.clearedOrders,
      clearedQuotes: report.clearedQuotes,
      clearedAppointments: report.clearedAppointments,
      removedPhotos: report.removedPhotos.length,
      removedPhotoFiles: removedFiles,
      scrubbedAudit: report.scrubbedAudit,
      purgedAudit: report.purgedAudit,
    },
    null,
    2,
  ),
);
if (!apply) {
  console.log("Dry-run: nada foi gravado. Use --apply para executar.");
}
