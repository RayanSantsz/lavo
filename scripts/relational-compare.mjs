#!/usr/bin/env node
/**
 * Comparador de snapshots do modo shadow/canônico.
 *
 * Lê o documento jsonb (arquivo de backup por padrão, ou `lavo_state/main` com
 * `--from-db`), monta o slice de cada tenant e compara com
 * `app_tenant_snapshot()` lido como `lavo_app` (RLS + app.tenant_id). Também
 * confere o espelho `lavo_state_tenant` pela visão ativa.
 *
 * Não imprime valores: só hashes, caminhos e contagens. Nunca aplica DDL.
 *
 * Uso:
 *   $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
 *   $env:LAVO_STAGE_SSL="disable"
 *   node scripts/relational-compare.mjs
 *   node scripts/relational-compare.mjs --from-db
 *   node scripts/relational-compare.mjs --tenant tnt_nimbus
 */
import pg from "pg";
import {
  buildTenantView,
  diffViews,
  hashCanonical,
  hashTenantView,
  latestBackupFile,
  loadDatabaseFile,
} from "./import-jsonb.mjs";

const args = process.argv.slice(2);
const FROM_DB = args.includes("--from-db");
const ALLOW_REMOTE = args.includes("--allow-remote");
const ONLY = new Set();
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === "--tenant") {
    const value = args[index + 1];
    if (!value) {
      console.error("--tenant exige um id.");
      process.exit(2);
    }
    ONLY.add(value);
    index += 1;
  }
}

const url = process.env.LAVO_STAGE_DATABASE_URL;
if (!url) {
  console.error("LAVO_STAGE_DATABASE_URL é obrigatória. Nada foi executado.");
  process.exit(2);
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL === url) {
  console.error("Recusado: LAVO_STAGE_DATABASE_URL é idêntica a DATABASE_URL (produção?).");
  process.exit(2);
}

const parsed = new URL(url);
const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
if (!localHosts.has(parsed.hostname) && !ALLOW_REMOTE) {
  console.error("Recusado: host remoto. Use --allow-remote conscientemente.");
  process.exit(2);
}

const schema = process.env.LAVO_STAGE_SCHEMA || "public";
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
  console.error(`LAVO_STAGE_SCHEMA inválido: ${schema}`);
  process.exit(2);
}

const ssl =
  process.env.LAVO_STAGE_SSL === "disable"
    ? false
    : { rejectUnauthorized: false };

function ident(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

/** version/seededAt são globais e ficam fora do hash por tenant. */
function pickCollections(data) {
  const out = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (key !== "version" && key !== "seededAt") out[key] = value;
  }
  return out;
}

async function loadDocument(client) {
  if (!FROM_DB) {
    const file = latestBackupFile();
    if (!file) {
      console.error("Nenhum backup em .data/backups. Use --from-db para ler lavo_state/main.");
      process.exit(2);
    }
    const loaded = loadDatabaseFile(file);
    console.log(`Documento: ${loaded.file}`);
    return { source: "arquivo", database: loaded.database };
  }
  const { rows } = await client.query(`select data from ${ident(schema)}.lavo_state where id = 'main'`);
  if (!rows[0]?.data) {
    console.error("lavo_state/main ausente no banco.");
    process.exit(2);
  }
  const data = typeof rows[0].data === "string" ? JSON.parse(rows[0].data) : rows[0].data;
  console.log("Documento: lavo_state/main (banco)");
  return { source: "banco", database: data };
}

async function readAsApp(client, tenantId) {
  await client.query("begin");
  try {
    await client.query(`set local role ${ident("lavo_app")}`);
    await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    const snapshot = await client.query(
      `select ${ident(schema)}.app_tenant_snapshot() as data`,
    );
    const mirror = await client.query(
      `select data from ${ident(schema)}.lavo_state_tenant where tenant_id = $1`,
      [tenantId],
    );
    await client.query("commit");
    const data = typeof snapshot.rows[0]?.data === "string"
      ? JSON.parse(snapshot.rows[0].data)
      : snapshot.rows[0]?.data;
    const mirrorData = mirror.rows[0]?.data == null
      ? null
      : typeof mirror.rows[0].data === "string"
        ? JSON.parse(mirror.rows[0].data)
        : mirror.rows[0].data;
    return { snapshot: data, mirror: mirrorData };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

async function main() {
  const client = new pg.Client({ connectionString: url, ssl });
  await client.connect();
  let failures = 0;
  try {
    const { source, database } = await loadDocument(client);
    const tenants = (database.tenants ?? []).filter((tenant) => !tenant.deletedAt);
    const selected = tenants.filter((tenant) => ONLY.size === 0 || ONLY.has(tenant.id));
    if (selected.length === 0) {
      console.error("Nenhum tenant selecionado.");
      process.exit(1);
    }

    console.log(`${selected.length} tenant(s) · documento=${source} · schema=${schema}`);
    for (const tenant of selected) {
      const sourceView = buildTenantView(database, tenant.id);
      const sourceHash = hashTenantView(sourceView);
      const { snapshot, mirror } = await readAsApp(client, tenant.id);

      const snapshotView = snapshot ? pickCollections(snapshot) : null;
      const dbHash = snapshotView ? hashCanonical(snapshotView) : "<ausente>";
      const mirrorView = mirror ? buildTenantView(mirror, tenant.id) : null;
      const mirrorHash = mirrorView ? hashTenantView(mirrorView) : "<ausente>";

      const snapshotDiff = snapshotView ? diffViews(sourceView, snapshotView) : ["snapshot ausente"];
      const mirrorDiff = mirrorView ? diffViews(sourceView, mirrorView) : ["espelho ausente"];

      const ok = snapshotDiff.length === 0 && mirrorDiff.length === 0;
      if (!ok) failures += 1;
      console.log(
        `${ok ? "OK" : "DIVERGE"} ${tenant.id}: origem=${sourceHash.slice(0, 12)} ` +
          `banco=${String(dbHash).slice(0, 12)} espelho=${String(mirrorHash).slice(0, 12)}`,
      );
      for (const line of snapshotDiff.slice(0, 8)) console.log(`  snapshot ${line}`);
      for (const line of mirrorDiff.slice(0, 8)) console.log(`  espelho ${line}`);
    }

    if (failures > 0) {
      console.error(`Falha: ${failures}/${selected.length} tenant(s) divergente(s).`);
      process.exitCode = 1;
    } else {
      console.log(`Verificação OK: ${selected.length}/${selected.length} tenants.`);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
