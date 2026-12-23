#!/usr/bin/env node
/**
 * Ensaio de restauração do último dump cifrado do Lavô.
 *
 * - Descriptografa o dump mais recente em memória e grava um temporário.
 * - Recria o banco `lavo_drill` no Postgres local (porta 55432).
 * - Restaura com pg_restore e compara contagens e o SHA-256 canônico do
 *   `lavo_state` com o manifesto gerado no dump.
 * - Mede o RTO e grava o relatório em D:/Lavo-backups/drills.
 *
 * Uso:
 *   node scripts/db-restore-drill.mjs
 *   node scripts/db-restore-drill.mjs --file D:/Lavo-backups/lavo-....dump.enc
 */
import { spawnSync } from "node:child_process";
import { createDecipheriv, createHash } from "node:crypto";
import {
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

const args = process.argv.slice(2);
const fileArgIndex = args.indexOf("--file");
const databaseArgIndex = args.indexOf("--database");
const backupDir = path.resolve(process.env.LAVO_BACKUP_DIR ?? "D:/Lavo-backups");
const pgBin = process.env.LAVO_PG_BIN ?? "D:/Lavo-tools/pgsql/bin";
const pgRestore = path.join(pgBin, "pg_restore.exe");
const pgCtl = path.join(pgBin, "pg_ctl.exe");
const dropdb = path.join(pgBin, "dropdb.exe");
const createdb = path.join(pgBin, "createdb.exe");
const psql = path.join(pgBin, "psql.exe");
const dataDir = process.env.LAVO_PG_DATA ?? "D:/Lavo-tools/pgdata";
const host = "127.0.0.1";
const port = process.env.LAVO_DRILL_PORT ?? "55432";
const database = databaseArgIndex >= 0 ? args[databaseArgIndex + 1] : "lavo_drill";
if (!/^[a-z_][a-z0-9_]*$/.test(database ?? "")) {
  throw new Error("Nome de banco inválido. Use --database lavo_staging.");
}
const keyFile = path.join(backupDir, "keys", "lavo-backup.key");
const drillDir = path.join(backupDir, "drills");
const tmpDir = path.join(backupDir, "tmp");

mkdirSync(drillDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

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

function latestDump() {
  if (fileArgIndex >= 0 && args[fileArgIndex + 1]) {
    return path.resolve(args[fileArgIndex + 1]);
  }
  const files = readdirSync(backupDir)
    .filter((name) => /^lavo-.*\.dump\.enc$/.test(name))
    .map((name) => path.join(backupDir, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!files.length) throw new Error(`Nenhum dump .enc em ${backupDir}.`);
  return files[0];
}

function decryptFile(source, key) {
  const payload = readFileSync(source);
  if (payload.subarray(0, 7).toString("utf8") !== "LAVOBK1") {
    throw new Error("Arquivo cifrado com cabeçalho inválido.");
  }
  const iv = payload.subarray(7, 19);
  const tag = payload.subarray(19, 35);
  const ciphertext = payload.subarray(35);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(payload.subarray(0, 7));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function run(command, commandArgs, label, env = process.env) {
  const result = spawnSync(command, commandArgs, {
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim().split("\n").slice(-8).join(" | ");
    throw new Error(`${label} falhou (código ${result.status}): ${detail}`);
  }
  return result;
}

function localEnv() {
  return {
    ...process.env,
    PGHOST: host,
    PGPORT: port,
    PGUSER: "postgres",
    PGDATABASE: database,
    PGSSLMODE: "disable",
  };
}

function ensureCluster() {
  const ready = spawnSync(psql, ["-h", host, "-p", port, "-U", "postgres", "-d", "postgres", "-c", "select 1"], {
    encoding: "utf8",
    env: { ...process.env, PGSSLMODE: "disable" },
  });
  if (ready.status === 0) return;
  if (!existsSync(dataDir)) {
    throw new Error(`Cluster local não existe em ${dataDir}. Rode scripts/local-pg.ps1 init.`);
  }
  console.log("Cluster local parado; iniciando...");
  run(
    pgCtl,
    ["-D", dataDir, "-l", path.join(dataDir, "server.log"), "-o", `-p ${port} -c listen_addresses=${host}`, "start"],
    "pg_ctl start",
  );
}

function createRoles() {
  run(
    psql,
    [
      "-h",
      host,
      "-p",
      port,
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `do $$
       begin
         if not exists (select 1 from pg_roles where rolname = 'lavo_app') then
           create role lavo_app login nosuperuser nocreatedb nocreaterole nobypassrls password 'lavo_local';
         else
           alter role lavo_app login nosuperuser nocreatedb nocreaterole nobypassrls password 'lavo_local';
         end if;
         if not exists (select 1 from pg_roles where rolname = 'lavo_migrator') then
           create role lavo_migrator nologin nosuperuser nocreatedb nocreaterole bypassrls;
         end if;
         if not exists (select 1 from pg_roles where rolname = 'lavo_auth') then
           create role lavo_auth nologin nosuperuser nocreatedb nocreaterole bypassrls;
         end if;
       end $$;`,
    ],
    "criar roles locais",
    { ...process.env, PGSSLMODE: "disable" },
  );
}

function grantRuntime() {
  run(
    psql,
    [
      "-h",
      host,
      "-p",
      port,
      "-U",
      "postgres",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `do $$
       begin
         if to_regclass('public.lavo_state') is not null then
           execute 'alter table public.lavo_state owner to lavo_app';
           execute 'alter table public.lavo_state enable row level security';
         end if;
       end $$;
       grant usage on schema public to lavo_app;
       do $$
       begin
         if to_regclass('public.lavo_state') is not null then
           execute 'grant select, insert, update on public.lavo_state to lavo_app';
         end if;
       end $$;`,
    ],
    "grants locais do runtime",
    { ...process.env, PGSSLMODE: "disable" },
  );
}

async function verify(manifest) {
  const pool = new pg.Pool({
    host,
    port: Number(port),
    user: "postgres",
    database,
    ssl: false,
    max: 1,
  });
  const client = await pool.connect();
  try {
    const state = await client.query("select data, updated_at from lavo_state where id = 'main'");
    if (!state.rowCount) throw new Error("lavo_state/main não voltou no restore.");
    const dataHash = canonicalHash(state.rows[0].data);
    const updatedAt = new Date(state.rows[0].updated_at).toISOString();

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

    const mismatches = [];
    if (dataHash !== manifest.source.dataSha256) {
      mismatches.push(`sha256 do lavo_state: esperado ${manifest.source.dataSha256}, obtido ${dataHash}`);
    }
    if (manifest.source.lavoStateUpdatedAt && updatedAt !== manifest.source.lavoStateUpdatedAt) {
      mismatches.push(`updated_at: esperado ${manifest.source.lavoStateUpdatedAt}, obtido ${updatedAt}`);
    }
    for (const [table, expected] of Object.entries(manifest.source.tableCounts ?? {})) {
      if (!(table in counts)) {
        mismatches.push(`tabela ausente: ${table}`);
      } else if (counts[table] !== expected) {
        mismatches.push(`${table}: esperado ${expected}, obtido ${counts[table]}`);
      }
    }

    return { dataHash, updatedAt, counts, mismatches };
  } finally {
    client.release();
    await pool.end();
  }
}

const started = Date.now();
let tmpFile = null;
try {
  const dumpFile = latestDump();
  const manifestFile = dumpFile.replace(/\.dump\.enc$/, ".json");
  if (!existsSync(manifestFile)) throw new Error(`Manifesto ausente: ${manifestFile}`);
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  if (!existsSync(keyFile)) throw new Error(`Chave ausente: ${keyFile}`);
  const key = Buffer.from(readFileSync(keyFile, "utf8").trim(), "hex");
  if (key.length !== 32) throw new Error("Chave de backup inválida.");

  console.log(`Dump: ${path.basename(dumpFile)}`);
  console.log(`Origem: ${manifest.source.host} / ${manifest.source.database}, ${manifest.createdAt}`);

  const plain = decryptFile(dumpFile, key);
  const dumpSha = sha256(plain);
  if (dumpSha !== manifest.dumpSha256) {
    throw new Error(`SHA-256 do dump não confere: ${dumpSha} != ${manifest.dumpSha256}`);
  }
  tmpFile = path.join(tmpDir, `drill-${Date.now()}.dump`);
  writeFileSync(tmpFile, plain);
  console.log(`Dump descriptografado e conferido (${(plain.length / 1024).toFixed(1)} KB).`);

  ensureCluster();
  createRoles();
  run(
    dropdb,
    ["-h", host, "-p", port, "-U", "postgres", "--if-exists", database],
    "dropdb",
    { ...process.env, PGSSLMODE: "disable" },
  );
  run(
    createdb,
    ["-h", host, "-p", port, "-U", "postgres", database],
    "createdb",
    { ...process.env, PGSSLMODE: "disable" },
  );

  const restore = spawnSync(
    pgRestore,
    [
      "--no-owner",
      "--no-privileges",
      "--schema=public",
      "--dbname",
      database,
      "--host",
      host,
      "--port",
      port,
      "--username",
      "postgres",
      "--no-password",
      tmpFile,
    ],
    { env: { ...localEnv() }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (restore.status !== 0) {
    const detail = (restore.stderr || "").trim().split("\n").slice(-10).join(" | ");
    throw new Error(`pg_restore falhou (código ${restore.status}): ${detail}`);
  }

  const verified = await verify(manifest);
  if (verified.mismatches.length) {
    throw new Error(`Restore divergente: ${verified.mismatches.join("; ")}`);
  }
  grantRuntime();

  const seconds = (Date.now() - started) / 1000;
  const report = {
    createdAt: new Date().toISOString(),
    dump: path.basename(dumpFile),
    database,
    source: manifest.source.host,
    sourceUpdatedAt: manifest.source.lavoStateUpdatedAt,
    dataSha256: verified.dataHash,
    tableCounts: verified.counts,
    rtoSeconds: seconds,
    result: "ok",
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportJson = path.join(drillDir, `${database === "lavo_drill" ? "drill" : "staging"}-${stamp}.json`);
  const reportMd = path.join(drillDir, `${database === "lavo_drill" ? "drill" : "staging"}-${stamp}.md`);
  writeFileSync(reportJson, JSON.stringify(report, null, 2), "utf8");
  writeFileSync(
    reportMd,
    `# Ensaio de restauração\n\n- Dump: ${report.dump}\n- Banco local: ${report.database}\n- Origem: ${report.source}\n- Dados na origem: ${report.sourceUpdatedAt}\n- SHA-256 do estado: ${report.dataSha256}\n- Tabelas conferidas: ${Object.keys(report.tableCounts).length}\n- RTO medido: ${seconds.toFixed(1)} s\n- Resultado: OK\n`,
    "utf8",
  );

  console.log(`Restore OK: ${Object.keys(verified.counts).length} tabelas, SHA-256 igual, RTO ${seconds.toFixed(1)} s.`);
  console.log(`Relatório: ${reportMd}`);
} catch (error) {
  console.error(`Ensaio falhou: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  if (tmpFile && existsSync(tmpFile)) rmSync(tmpFile, { force: true });
}
