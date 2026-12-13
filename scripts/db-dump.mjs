#!/usr/bin/env node
/**
 * Dump diário do Postgres do Lavô, com verificação, criptografia e retenção.
 *
 * - Lê DATABASE_URL de .env.local/.env (nunca imprime a senha).
 * - Roda pg_dump no schema public, formato custom.
 * - Confere o arquivo com pg_restore --list.
 * - Criptografa com AES-256-GCM e apaga o dump em texto claro.
 * - Copia o arquivo cifrado e o manifesto para o OneDrive.
 * - Mantém 30 dias de dumps + o primeiro de cada mês por 12 meses.
 *
 * Uso:
 *   node scripts/db-dump.mjs
 *   node scripts/db-dump.mjs --no-mirror --keep-plain
 *
 * Variáveis opcionais:
 *   LAVO_BACKUP_DIR   (padrão D:/Lavo-backups)
 *   LAVO_ONEDRIVE_DIR (padrão <OneDrive>/Lavo-backups)
 *   LAVO_PG_BIN       (pasta com pg_dump/pg_restore; padrão D:/Lavo-tools/pgsql/bin)
 */
import { spawnSync } from "node:child_process";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";
import pg from "pg";

for (const file of [".env.local", ".env"]) {
  try {
    loadEnvFile(file);
  } catch {
    // arquivo opcional
  }
}

const args = new Set(process.argv.slice(2));
const mirror = !args.has("--no-mirror");
const keepPlain = args.has("--keep-plain");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL ausente. Configure a string do Supabase/Postgres.");
  process.exit(1);
}

const backupDir = path.resolve(process.env.LAVO_BACKUP_DIR ?? "D:/Lavo-backups");
const keyDir = path.join(backupDir, "keys");
const keyFile = path.join(keyDir, "lavo-backup.key");
const logDir = path.join(backupDir, "logs");
const tmpDir = path.join(backupDir, "tmp");
const pgBin = process.env.LAVO_PG_BIN ?? "D:/Lavo-tools/pgsql/bin";
const pgDump = path.join(pgBin, "pg_dump.exe");
const pgRestore = path.join(pgBin, "pg_restore.exe");

for (const dir of [backupDir, keyDir, logDir, tmpDir]) {
  mkdirSync(dir, { recursive: true });
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const baseName = `lavo-${stamp}`;
const plainFile = path.join(tmpDir, `${baseName}.dump`);
const encFile = path.join(backupDir, `${baseName}.dump.enc`);
const manifestFile = path.join(backupDir, `${baseName}.json`);
const logFile = path.join(logDir, `backup-${stamp.slice(0, 10)}.log`);

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  writeFileSync(logFile, `${line}\n`, { flag: "a" });
}

function fail(message) {
  log(`ERRO: ${message}`);
  process.exitCode = 1;
}

function assertTool(file) {
  if (!existsSync(file)) {
    throw new Error(`Ferramenta não encontrada: ${file}. Use LAVO_PG_BIN.`);
  }
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

/** JSON com chaves ordenadas, para comparar jsonb sem depender da ordem. */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
}

function canonicalHash(value) {
  return sha256(Buffer.from(JSON.stringify(canonical(value)), "utf8"));
}

function loadKey() {
  if (existsSync(keyFile)) {
    const key = readFileSync(keyFile, "utf8").trim();
    if (/^[0-9a-f]{64}$/.test(key)) return Buffer.from(key, "hex");
    throw new Error(`Chave inválida em ${keyFile}`);
  }
  const key = randomBytes(32);
  writeFileSync(keyFile, key.toString("hex"), { encoding: "utf8", mode: 0o600 });
  log(`Chave de backup criada em ${keyFile}. Guarde também no cofre do OpenBot.`);
  return key;
}

function encryptFile(source, target, key) {
  const plain = readFileSync(source);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const magic = Buffer.from("LAVOBK1", "utf8");
  cipher.setAAD(magic);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  writeFileSync(target, Buffer.concat([magic, iv, tag, ciphertext]), {
    mode: 0o600,
  });
}

function decryptFile(source, key) {
  const payload = readFileSync(source);
  const magic = payload.subarray(0, 7);
  if (magic.toString("utf8") !== "LAVOBK1") {
    throw new Error("Arquivo cifrado com cabeçalho inválido.");
  }
  const iv = payload.subarray(7, 19);
  const tag = payload.subarray(19, 35);
  const ciphertext = payload.subarray(35);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(magic);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function pgEnv() {
  const parsed = new URL(url);
  return {
    ...process.env,
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || "5432",
    PGUSER: decodeURIComponent(parsed.username),
    PGPASSWORD: decodeURIComponent(parsed.password),
    PGDATABASE: parsed.pathname.replace(/^\//, "") || "postgres",
    PGSSLMODE: process.env.LAVO_DB_SSL === "disable" ? "disable" : "require",
    PGCONNECT_TIMEOUT: "30",
  };
}

function run(command, commandArgs, env, label) {
  const result = spawnSync(command, commandArgs, {
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim().split("\n").slice(-6).join(" | ");
    throw new Error(`${label} falhou (código ${result.status}): ${detail}`);
  }
  return result;
}

async function sourceFacts() {
  const parsed = new URL(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 30_000,
    ssl:
      process.env.LAVO_DB_SSL === "disable"
        ? false
        : { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    const state = await client.query(
      "select data, updated_at from lavo_state where id = 'main'",
    );
    if (!state.rowCount) throw new Error("lavo_state/main não existe.");
    const tables = await client.query(`
      select table_name
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name
    `);
    const counts = {};
    for (const row of tables.rows) {
      const table = row.table_name;
      const count = await client.query(
        `select count(*)::bigint as total from public."${table.replace(/"/g, '""')}"`,
      );
      counts[table] = Number(count.rows[0].total);
    }
    const data = state.rows[0].data;
    return {
      host: parsed.hostname,
      database: parsed.pathname.replace(/^\//, "") || "postgres",
      data,
      dataSha256: canonicalHash(data),
      updatedAt: new Date(state.rows[0].updated_at).toISOString(),
      counts,
      collectionCounts: {
        tenants: data?.tenants?.length ?? 0,
        users: data?.users?.length ?? 0,
        customers: data?.customers?.length ?? 0,
        quotes: data?.quotes?.length ?? 0,
        workOrders: data?.workOrders?.length ?? 0,
        payments: data?.payments?.length ?? 0,
        auditLogs: data?.auditLogs?.length ?? 0,
      },
    };
  } finally {
    client.release();
    await pool.end();
  }
}

function prune(dir) {
  const files = readdirSync(dir)
    .filter((name) => /^lavo-.*\.dump\.enc$/.test(name))
    .map((name) => {
      const full = path.join(dir, name);
      return { name, full, time: statSync(full).mtimeMs };
    })
    .sort((a, b) => b.time - a.time);

  const keep = new Set();
  const now = Date.now();
  const days30 = 30 * 24 * 60 * 60 * 1000;
  const months = new Set();

  for (const file of files) {
    const date = new Date(file.time);
    const age = now - file.time;
    if (age <= days30) {
      keep.add(file.name);
      continue;
    }
    const monthKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    if (!months.has(monthKey) && months.size < 12) {
      months.add(monthKey);
      keep.add(file.name);
    }
  }

  let removed = 0;
  for (const file of files) {
    if (keep.has(file.name)) continue;
    rmSync(file.full, { force: true });
    const manifest = file.full.replace(/\.dump\.enc$/, ".json");
    if (existsSync(manifest)) rmSync(manifest, { force: true });
    removed += 1;
  }
  return { total: files.length, kept: keep.size, removed };
}

try {
  assertTool(pgDump);
  assertTool(pgRestore);

  log(`Iniciando dump de ${new URL(url).hostname} (schema public).`);
  const before = await sourceFacts();
  log(
    `Origem: lavo_state atualizado em ${before.updatedAt}; ` +
      `${Object.keys(before.counts).length} tabelas; ` +
      `tenants=${before.collectionCounts.tenants} clientes=${before.collectionCounts.customers} OS=${before.collectionCounts.workOrders}.`,
  );

  const env = pgEnv();
  run(
    pgDump,
    [
      "--format=custom",
      "--compress=9",
      "--schema=public",
      "--no-password",
      `--file=${plainFile}`,
    ],
    env,
    "pg_dump",
  );

  const plainSize = statSync(plainFile).size;
  if (plainSize < 1024) throw new Error(`Dump pequeno demais: ${plainSize} bytes.`);

  const list = run(pgRestore, ["--list", plainFile], env, "pg_restore --list");
  const entries = list.stdout.split("\n").filter((line) => /^\d+;/.test(line)).length;
  if (!/lavo_state/.test(list.stdout)) {
    throw new Error("O dump não contém a tabela lavo_state.");
  }

  const dumpSha = sha256(readFileSync(plainFile));
  const key = loadKey();
  encryptFile(plainFile, encFile, key);

  const roundTrip = decryptFile(encFile, key);
  if (sha256(roundTrip) !== dumpSha) {
    throw new Error("O arquivo cifrado não voltou idêntico ao dump.");
  }
  log("Criptografia verificada: o arquivo cifrado volta ao dump original.");

  if (!keepPlain) rmSync(plainFile, { force: true });

  const manifest = {
    createdAt: new Date().toISOString(),
    file: path.basename(encFile),
    bytes: statSync(encFile).size,
    dumpSha256: dumpSha,
    encryption: "aes-256-gcm",
    keyFile,
    keyFingerprint: sha256(key).slice(0, 16),
    pgDumpVersion: run(pgDump, ["--version"], env, "pg_dump --version").stdout.trim(),
    pgRestoreEntries: entries,
    source: {
      host: before.host,
      database: before.database,
      lavoStateUpdatedAt: before.updatedAt,
      dataSha256: before.dataSha256,
      tableCounts: before.counts,
      collections: before.collectionCounts,
    },
    retention: "30 dias + primeiro dump de cada mês por 12 meses",
    mirror: null,
  };

  let mirrorTarget = null;
  if (mirror) {
    const candidates = [
      process.env.LAVO_ONEDRIVE_DIR,
      process.env.OneDrive ? path.join(process.env.OneDrive, "Lavo-backups") : null,
      path.join(process.env.USERPROFILE ?? "", "OneDrive", "Lavo-backups"),
    ].filter(Boolean);
    const target = candidates.find((dir) => existsSync(path.dirname(dir)));
    if (target) {
      mirrorTarget = target;
      mkdirSync(target, { recursive: true });
      copyFileSync(encFile, path.join(target, path.basename(encFile)));
      manifest.mirror = target;
      writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), "utf8");
      writeFileSync(path.join(target, path.basename(manifestFile)), JSON.stringify(manifest, null, 2), "utf8");
      log(`Cópia cifrada no OneDrive: ${target}`);
    } else {
      log("OneDrive não encontrado; backup ficou só local.");
    }
  }

  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), "utf8");
  const pruned = prune(backupDir);
  let mirrorPruned = null;
  if (mirrorTarget) mirrorPruned = prune(mirrorTarget);

  log(
    `Backup OK: ${path.basename(encFile)} (${(manifest.bytes / 1024).toFixed(1)} KB), ` +
      `${entries} objetos, sha256=${dumpSha.slice(0, 12)}…, retenção ${pruned.kept}/${pruned.total} (${pruned.removed} removidos).`,
  );
  if (mirrorPruned) {
    log(
      `Retenção no espelho: ${mirrorPruned.kept}/${mirrorPruned.total} (${mirrorPruned.removed} removidos).`,
    );
  }
  log(`Manifesto: ${manifestFile}`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
  if (existsSync(plainFile)) rmSync(plainFile, { force: true });
  process.exitCode = 1;
}
