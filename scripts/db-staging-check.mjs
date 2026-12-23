#!/usr/bin/env node
/**
 * Portão de aceite do banco relacional no staging local.
 *
 * Roda somente contra 127.0.0.1 (nunca contra o Supabase publicado) e verifica:
 * - as 24 tabelas de negócio existem;
 * - todas têm RLS + FORCE;
 * - policy por comando (4 nas tabelas com tenant_id, 3 em tenants);
 * - nenhum grant para anon/authenticated;
 * - lavo_app sem superuser/bypass e lavo_migrator/lavo_auth com bypass;
 * - FKs compostas (id, tenant_id) presentes.
 *
 * Uso:
 *   node scripts/db-staging-check.mjs
 *   LAVO_STAGING_URL=postgres://postgres@127.0.0.1:55432/lavo_staging node scripts/db-staging-check.mjs
 */
import pg from "pg";

const url =
  process.env.LAVO_STAGING_URL ??
  "postgres://postgres@127.0.0.1:55432/lavo_staging";

const parsed = new URL(url);
if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
  console.error(`Recusado: ${parsed.hostname} não é local. Este portão não roda em produção.`);
  process.exit(1);
}

const businessTables = [
  "tenants",
  "users",
  "subscriptions",
  "subscription_invoices",
  "customers",
  "sites",
  "equipment",
  "service_catalog",
  "quotes",
  "quote_items",
  "work_orders",
  "work_order_items",
  "work_order_stage_history",
  "maintenance_contracts",
  "maintenance_contract_equipment",
  "maintenance_visits",
  "contract_invoices",
  "photos",
  "payments",
  "appointments",
  "stock_items",
  "stock_movements",
  "expenses",
  "audit_logs",
];

const era = (table) => (table === "tenants" ? 3 : 4);
const failures = [];
const notes = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

const pool = new pg.Pool({ connectionString: url, max: 1, ssl: false });
const client = await pool.connect();

try {
  const applied = await client.query("select to_regclass('public.customers') as customers");
  if (!applied.rows[0]?.customers) {
    console.log("Schema relacional ainda não aplicado no staging (customers ausente).");
    console.log("Rode a 0002 e repita o portão. Nada foi alterado.");
    process.exit(2);
  }

  const roles = await client.query(`
    select rolname, rolsuper, rolbypassrls, rolcanlogin
    from pg_roles
    where rolname in ('lavo_app','lavo_migrator','lavo_auth')
    order by rolname
  `);
  const byRole = Object.fromEntries(roles.rows.map((row) => [row.rolname, row]));
  check(byRole.lavo_app, "role lavo_app ausente");
  check(byRole.lavo_migrator, "role lavo_migrator ausente");
  check(byRole.lavo_auth, "role lavo_auth ausente");
  if (byRole.lavo_app) {
    check(!byRole.lavo_app.rolsuper, "lavo_app é superuser");
    check(!byRole.lavo_app.rolbypassrls, "lavo_app tem BYPASSRLS");
    check(byRole.lavo_app.rolcanlogin, "lavo_app sem login");
  }
  if (byRole.lavo_migrator) check(byRole.lavo_migrator.rolbypassrls, "lavo_migrator sem BYPASSRLS");
  if (byRole.lavo_auth) check(byRole.lavo_auth.rolbypassrls, "lavo_auth sem BYPASSRLS");

  const tables = await client.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'`,
  );
  const tableMap = Object.fromEntries(tables.rows.map((row) => [row.relname, row]));
  for (const table of businessTables) {
    const info = tableMap[table];
    if (!info) {
      failures.push(`tabela ausente: ${table}`);
      continue;
    }
    check(info.relrowsecurity, `${table}: RLS desligada`);
    check(info.relforcerowsecurity, `${table}: FORCE RLS desligado`);
    const policies = await client.query(
      `select cmd from pg_policies where schemaname = 'public' and tablename = $1`,
      [table],
    );
    const commands = new Set(policies.rows.map((row) => row.cmd));
    check(policies.rowCount === era(table), `${table}: ${policies.rowCount} policies, esperado ${era(table)}`);
    for (const cmd of table === "tenants" ? ["SELECT", "UPDATE", "DELETE"] : ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      check(commands.has(cmd), `${table}: policy de ${cmd} ausente`);
    }
  }

  const grants = await client.query(
    `select grantee, table_name, privilege_type
     from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon','authenticated')`,
  );
  check(grants.rowCount === 0, `${grants.rowCount} grants para anon/authenticated`);

  const compositeFks = await client.query(`
    select count(*)::int as total
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and c.contype = 'f'
      and array_length(c.conkey, 1) = 2
  `);
  check(compositeFks.rows[0].total > 0, "nenhuma FK composta encontrada");
  notes.push(`FKs compostas: ${compositeFks.rows[0].total}`);

  const counts = await client.query(`
    select 'customers' as tabela, count(*)::int as total from customers
    union all select 'work_orders', count(*)::int from work_orders
    union all select 'quotes', count(*)::int from quotes
    union all select 'photos', count(*)::int from photos
  `);
  notes.push(`Contagens: ${counts.rows.map((row) => `${row.tabela}=${row.total}`).join(", ")}`);
} finally {
  client.release();
  await pool.end();
}

for (const note of notes) console.log(note);
if (failures.length) {
  console.error(`Portão reprovado (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Portão aprovado: 24 tabelas, RLS + FORCE, policies por comando, sem grants indevidos.");
