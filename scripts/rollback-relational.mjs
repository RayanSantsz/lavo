#!/usr/bin/env node
/**
 * Rollback do provider relacional para o provider `postgres` (documento jsonb).
 *
 * Lê todos os slices de `lavo_state_tenant` (espelho escrito na mesma transação
 * de cada mutação), remonta o DatabaseShape global, confere os checksums por
 * tenant e grava `lavo_state/main` em uma única transação. Também devolve ao
 * `lavo_app` o SELECT/INSERT/UPDATE em `lavo_state` (RLS desligada; anon e
 * authenticated seguem sem grant), que a 0002 revogou ao congelar o legado.
 *
 * Uso (dry-run por padrão; nada é escrito sem --apply):
 *   $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
 *   $env:LAVO_STAGE_SSL="disable"
 *   node scripts/rollback-relational.mjs
 *   node scripts/rollback-relational.mjs --apply
 *   node scripts/rollback-relational.mjs --file .data/backups/lavo-state-....json.enc --apply
 *
 * Segurança:
 *   - recusa host remoto sem `--allow-remote`;
 *   - recusa URL igual a DATABASE_URL;
 *   - `--file` opcional compara o espelho com um snapshot conhecido; divergência
 *     aborta, salvo `--allow-divergence` (mudanças legítimas após o snapshot).
 *   - a verificação pós-escrita roda antes do commit; erro reverte tudo.
 *   - não dropa tabelas nem o espelho (ficam para forense/segunda tentativa).
 */
import { createHash } from "node:crypto";
import pg from "pg";
import {
  buildDatabaseFromMirrors,
  buildTenantView,
  hashTenantView,
  loadDatabaseFile,
  validateDatabase,
} from "./import-jsonb.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const allowRemote = args.includes("--allow-remote");
const allowDivergence = args.includes("--allow-divergence");
const fileIndex = args.indexOf("--file");
const compareFile = fileIndex >= 0 ? args[fileIndex + 1] : null;
if (fileIndex >= 0 && !compareFile) {
  console.error("--file exige um caminho de snapshot (.json ou .json.enc).");
  process.exit(2);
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

let parsed;
try {
  parsed = new URL(url);
} catch {
  console.error("LAVO_STAGE_DATABASE_URL inválida.");
  process.exit(2);
}
if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
  console.error("A URL precisa ser postgres:// ou postgresql://.");
  process.exit(2);
}
const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const local = localHosts.has(parsed.hostname);
if (!local && !allowRemote) {
  console.error(
    "Recusado: host remoto. Use --allow-remote conscientemente (e uma conexão admin, não a do app).",
  );
  process.exit(2);
}
const schema = process.env.LAVO_STAGE_SCHEMA || "public";
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
  console.error(`LAVO_STAGE_SCHEMA inválido: ${schema}`);
  process.exit(2);
}
const ssl = process.env.LAVO_STAGE_SSL === "disable" ? false : local ? false : { rejectUnauthorized: false };

function ident(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}
function qualified(name) {
  return `${ident(schema)}.${ident(name)}`;
}

const client = new pg.Client({ connectionString: url, ssl });
await client.connect();
try {
  const { rows } = await client.query(
    `select tenant_id, data, updated_at from ${qualified("lavo_state_tenant")} order by tenant_id`,
  );
  if (rows.length === 0) {
    throw new Error("lavo_state_tenant está vazio; não há espelho para remontar lavo_state/main.");
  }

  const database = buildDatabaseFromMirrors(rows);
  validateDatabase(database);
  const tenantIds = database.tenants.map((tenant) => tenant.id).sort();
  const hashes = {};
  for (const tenantId of tenantIds) {
    hashes[tenantId] = hashTenantView(buildTenantView(database, tenantId));
  }
  const aggregateSha256 = createHash("sha256")
    .update(JSON.stringify(Object.entries(hashes).sort(([left], [right]) => left.localeCompare(right))))
    .digest("hex");

  let compared = null;
  if (compareFile) {
    const expected = loadDatabaseFile(compareFile).database;
    const expectedIds = expected.tenants.map((tenant) => tenant.id).sort();
    const divergences = [];
    if (expectedIds.join(",") !== tenantIds.join(",")) {
      divergences.push(`lista de tenants difere (snapshot=${expectedIds.length}, espelho=${tenantIds.length})`);
    }
    for (const tenantId of tenantIds) {
      if (!expectedIds.includes(tenantId)) continue;
      if (hashTenantView(buildTenantView(expected, tenantId)) !== hashes[tenantId]) {
        divergences.push(`tenant ${tenantId} diverge do snapshot`);
      }
    }
    compared = {
      file: compareFile,
      ok: divergences.length === 0,
      divergences,
    };
    if (divergences.length > 0 && !allowDivergence) {
      console.error("Comparação com o snapshot divergiu:");
      for (const line of divergences) console.error(`  - ${line}`);
      console.error("Nada foi gravado. Use --allow-divergence se as mudanças forem legítimas.");
      process.exitCode = 1;
      compared = null;
    }
  }
  if (compared === null && compareFile) {
    // divergência abortou acima
  } else {
    const base = {
      mode: apply ? "apply" : "dry-run",
      target: `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}/${parsed.pathname.replace(/^\//, "") || "postgres"} · schema ${schema}`,
      tenants: tenantIds.length,
      tenantHashes: hashes,
      aggregateSha256,
      compared,
      tables: Object.fromEntries(
        Object.entries(database)
          .filter(([, value]) => Array.isArray(value))
          .map(([name, value]) => [name, value.length]),
      ),
    };

    if (!apply) {
      console.log(JSON.stringify({ ...base, result: "dry-run: nada foi gravado. Use --apply para executar." }, null, 2));
    } else {
      await client.query("begin");
      try {
        await client.query("select pg_advisory_xact_lock(hashtext('lavo_rollback_relational'))");
        const reg = await client.query("select to_regclass($1) as name", [`${schema}.lavo_state`]);
        if (!reg.rows[0]?.name) {
          throw new Error(`${schema}.lavo_state não existe; aplique a 0002 antes do rollback.`);
        }

        await client.query(
          `insert into ${qualified("lavo_state")} (id, data, updated_at)
           values ('main', $1::jsonb, now())
           on conflict (id) do update set data = excluded.data, updated_at = now()`,
          [JSON.stringify(database)],
        );

        // Devolve acesso legado ao runtime (o provider postgres lê/escreve como
        // lavo_app). RLS fica desligada; anon/authenticated continuam sem grant.
        await client.query(`alter table ${qualified("lavo_state")} disable row level security`);
        await client.query(`alter table ${qualified("lavo_state")} no force row level security`);
        await client.query(`revoke all on ${qualified("lavo_state")} from public`);
        for (const role of ["anon", "authenticated"]) {
          const exists = await client.query("select 1 from pg_roles where rolname = $1", [role]);
          if (exists.rowCount) {
            await client.query(`revoke all on ${qualified("lavo_state")} from ${ident(role)}`);
          }
        }
        const appRole = await client.query("select 1 from pg_roles where rolname = 'lavo_app'");
        if (appRole.rowCount) {
          await client.query(`grant select, insert, update on ${qualified("lavo_state")} to lavo_app`);
        }

        // Prova de leitura dentro da transação antes do commit.
        const check = await client.query(
          `select data from ${qualified("lavo_state")} where id = 'main'`,
        );
        const rawData = check.rows[0]?.data;
        const readBack = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
        for (const tenantId of tenantIds) {
          if (hashTenantView(buildTenantView(readBack, tenantId)) !== hashes[tenantId]) {
            throw new Error(`verificação pós-escrita falhou para tenant ${tenantId}; transação revertida.`);
          }
        }
        await client.query("commit");
        console.log(
          JSON.stringify(
            {
              ...base,
              result: "rollback aplicado em lavo_state/main; legacyAccessRestored=true",
              nextStep: "Publique com LAVO_DB_PROVIDER=postgres e rode o smoke (login, dashboard, OS, link público).",
            },
            null,
            2,
          ),
        );
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw error;
      }
    }
  }
} catch (error) {
  console.error(`ERRO: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
