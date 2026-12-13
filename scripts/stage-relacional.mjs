#!/usr/bin/env node
/**
 * Harness de staging da migração 0002_relacional.
 *
 * O que faz:
 *   1. conecta em LAVO_STAGE_DATABASE_URL (obrigatória);
 *   2. aplica prisma/migrations/0002_relacional/migration.sql em um schema
 *      isolado (LAVO_STAGE_SCHEMA, padrão `lavo_stage`), reescrevendo as
 *      referências `public.` para o schema alvo;
 *   3. cria dados mínimos de dois tenants (A e B), com ids determinísticos;
 *   4. roda as asserções de isolamento como `lavo_app` (SET LOCAL ROLE),
 *      incluindo leitura por tenant, insert cruzado, FK composta, login,
 *      token público, snapshot e grants negados.
 *
 * O que NÃO faz:
 *   * não conecta no Supabase publicado (recusa host remoto sem opt-in);
 *   * não lê nem imprime credenciais;
 *   * não roda no CI por padrão: exige um Postgres descartável/isolado.
 *
 * Uso (PowerShell):
 *   $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/postgres"
 *   node scripts/stage-relacional.mjs --reset
 *
 * Uso (bash):
 *   LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/postgres" \
 *     node scripts/stage-relacional.mjs --reset
 *
 * Flags:
 *   --reset            dropa o schema antes de aplicar (recusa `public` sem
 *                      --allow-public).
 *   --allow-public     permite usar LAVO_STAGE_SCHEMA=public (banco descartável).
 *   --ddl-only         aplica e semeia, mas NÃO roda as asserções de RLS.
 *                      Serve para validar sintaxe/DDL; não prova isolamento.
 *   --verbose          imprime cada SELECT/INSERT do seed.
 *
 * Variáveis:
 *   LAVO_STAGE_DATABASE_URL  obrigatória.
 *   LAVO_STAGE_SCHEMA        padrão `lavo_stage`; só [a-z_][a-z0-9_]*.
 *   LAVO_STAGE_SSL           `disable` para Postgres local sem TLS; o padrão é
 *                            TLS permissivo (Supabase usa certificado próprio).
 *   LAVO_STAGE_ALLOW_REMOTE  `1` libera host remoto (branch Supabase, etc.).
 *
 * Segurança: o script recusa a URL se ela for idêntica a DATABASE_URL. Ainda
 * assim, a decisão de onde rodar é humana: use um banco descartável.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SQL_PATH = path.join(ROOT, "prisma", "migrations", "0002_relacional", "migration.sql");

const args = new Set(process.argv.slice(2));
const RESET = args.has("--reset");
const DDL_ONLY = args.has("--ddl-only");
const ALLOW_PUBLIC = args.has("--allow-public");
const VERBOSE = args.has("--verbose");

const url = process.env.LAVO_STAGE_DATABASE_URL;
if (!url) {
  console.error("LAVO_STAGE_DATABASE_URL é obrigatória. Nada foi executado.");
  console.error('Ex.: $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/postgres"');
  process.exit(2);
}

const schema = process.env.LAVO_STAGE_SCHEMA || "lavo_stage";
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
  console.error(`LAVO_STAGE_SCHEMA inválido: ${schema}. Use [a-z_][a-z0-9_]*.`);
  process.exit(2);
}
if (schema === "public" && !ALLOW_PUBLIC) {
  console.error("Schema `public` recusado sem --allow-public. Use o padrão `lavo_stage`.");
  process.exit(2);
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL === url) {
  console.error("Recusado: LAVO_STAGE_DATABASE_URL é idêntica a DATABASE_URL (produção?).");
  process.exit(2);
}

const parsed = new URL(url);
const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
if (!localHosts.has(parsed.hostname) && process.env.LAVO_STAGE_ALLOW_REMOTE !== "1") {
  console.error(
    `Recusado: host ${parsed.hostname} não é local. ` +
      "Use um Postgres descartável ou defina LAVO_STAGE_ALLOW_REMOTE=1 conscientemente.",
  );
  process.exit(2);
}
if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
  console.error("A URL precisa ser postgres:// ou postgresql://.");
  process.exit(2);
}

const id = (value) => `"${String(value).replaceAll('"', '""')}"`;
const ssl =
  process.env.LAVO_STAGE_SSL === "disable"
    ? false
    : localHosts.has(parsed.hostname)
      ? false
      : { rejectUnauthorized: false };

const results = [];
let failures = 0;
let isolationSkipped = false;

function record(ok, name, detail = "") {
  results.push({ ok, name, detail });
  if (!ok) failures += 1;
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function note(message) {
  console.log(`      ${message}`);
}

/**
 * As referências de schema no SQL são literais `public.` / `schema public` /
 * `set search_path = pg_catalog, public`. Trocar por token é seguro e não
 * confunde o papel PUBLIC (`from public` continua `from public`).
 */
function rewriteSql(sqlText, targetSchema) {
  return sqlText
    .replaceAll("set search_path = pg_catalog, public", `set search_path = pg_catalog, ${targetSchema}`)
    .replaceAll("schema public", `schema ${targetSchema}`)
    .replaceAll("public.", `${targetSchema}.`);
}

function snippetAt(text, position) {
  if (!position) return "";
  const at = Math.max(0, Number(position) - 1);
  const start = Math.max(0, at - 120);
  const end = Math.min(text.length, at + 120);
  return text.slice(start, end).replaceAll("\n", "\\n");
}

const client = new pg.Client({ connectionString: url, ssl });
try {
  await client.connect();
} catch (error) {
  console.error(`Não foi possível conectar em ${parsed.hostname}: ${error.message}`);
  process.exit(2);
}

async function main() {
  const me = (await client.query(
    `select current_user as role,
            (select rolsuper from pg_roles where rolname = current_user) as is_super,
            (select rolcreaterole from pg_roles where rolname = current_user) as can_create_role,
            current_setting('server_version') as version`,
  )).rows[0];

  console.log(`Banco: ${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""} · schema ${schema}`);
  console.log(`Executor: ${me.role} (super=${me.is_super}, createrole=${me.can_create_role}) · PostgreSQL ${me.version}\n`);

  if (!me.is_super && !me.can_create_role) {
    record(false, "executor com CREATEROLE/superuser", "use um Postgres descartável com admin");
    return;
  }

  // ---------------------------------------------------------------------------
  // 1. Schema e DDL
  // ---------------------------------------------------------------------------
  if (RESET) {
    await client.query(`drop schema if exists ${id(schema)} cascade`);
    console.log(`Schema ${schema} dropado (--reset).`);
  }
  await client.query(`create schema if not exists ${id(schema)}`);

  const sqlText = await readFile(SQL_PATH, "utf8");
  const rewritten = rewriteSql(sqlText, schema);

  try {
    await client.query("begin");
    await client.query(`set local search_path to ${id(schema)}`);
    await client.query(rewritten);
    await client.query("commit");
    record(true, "migration.sql aplicado", `${rewritten.length} bytes no schema ${schema}`);
  } catch (error) {
    await client.query("rollback").catch(() => {});
    record(false, "migration.sql aplicado", error.message);
    if (error.position) note(`Trecho: ${snippetAt(rewritten, error.position)}`);
    if (error.hint) note(`Hint: ${error.hint}`);
    if (error.detail) note(`Detail: ${error.detail}`);
    return;
  }

  // ---------------------------------------------------------------------------
  // 2. Catálogo: tabelas, RLS, policies, roles, grants, funções
  // ---------------------------------------------------------------------------
  const businessTables = [
    "tenants", "users", "subscriptions", "subscription_invoices", "customers",
    "sites", "equipment", "service_catalog", "quotes", "quote_items",
    "work_orders", "work_order_items", "work_order_stage_history",
    "maintenance_contracts", "maintenance_contract_equipment",
    "maintenance_visits", "contract_invoices", "photos", "payments",
    "appointments", "stock_items", "stock_movements", "expenses", "audit_logs",
  ];
  const rlsTables = [...businessTables, "lavo_state_tenant"];
  const policyCount = (table) => (table === "tenants" ? 3 : 4);

  const catalog = await client.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity,
            (select count(*)::int from pg_policies p
              where p.schemaname = $1 and p.tablename = c.relname) as policies
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = $1 and c.relkind = 'r'
      order by c.relname`,
    [schema],
  );
  const tableMap = new Map(catalog.rows.map((row) => [row.relname, row]));

  record(catalog.rowCount === 28, "28 tabelas criadas", `encontradas: ${catalog.rowCount}`);

  const missingRls = rlsTables.filter((table) => {
    const row = tableMap.get(table);
    return !row || !row.relrowsecurity || !row.relforcerowsecurity;
  });
  record(missingRls.length === 0, "RLS + FORCE em 24 tabelas de negócio + espelho", missingRls.join(", ") || "todas");

  const policyProblems = rlsTables.filter((table) => {
    const row = tableMap.get(table);
    return !row || row.policies !== policyCount(table);
  });
  record(policyProblems.length === 0, "policy por comando (4/4, 3 em tenants)", policyProblems.join(", ") || "ok");

  const roles = await client.query(
    `select rolname, rolsuper, rolbypassrls, rolcanlogin
       from pg_roles
      where rolname in ('lavo_app', 'lavo_migrator', 'lavo_auth')
      order by rolname`,
  );
  const roleMap = new Map(roles.rows.map((row) => [row.rolname, row]));
  const appRole = roleMap.get("lavo_app");
  const migrator = roleMap.get("lavo_migrator");
  const auth = roleMap.get("lavo_auth");
  record(!!appRole && appRole.rolcanlogin && !appRole.rolsuper && !appRole.rolbypassrls, "lavo_app: login sem super/bypass");
  record(!!migrator && !migrator.rolcanlogin && migrator.rolbypassrls, "lavo_migrator: nologin + bypass");
  record(!!auth && !auth.rolcanlogin && auth.rolbypassrls, "lavo_auth: nologin + bypass");

  const membership = await client.query(
    `select pg_has_role('lavo_app', 'lavo_migrator', 'MEMBER') as migrator_member,
            pg_has_role('lavo_app', 'lavo_auth', 'MEMBER') as auth_member`,
  );
  record(
    !membership.rows[0].migrator_member && !membership.rows[0].auth_member,
    "lavo_app não herda roles privilegiadas",
  );

  const badGrants = await client.query(
    `select grantee, table_name, privilege_type
       from information_schema.role_table_grants
      where table_schema = $1 and grantee in ('anon', 'authenticated')`,
    [schema],
  );
  record(badGrants.rowCount === 0, "zero grants para anon/authenticated", `${badGrants.rowCount}`);

  const appDelete = await client.query(
    `select count(*)::int as total
       from information_schema.role_table_grants
      where table_schema = $1 and grantee = 'lavo_app' and privilege_type = 'DELETE'`,
    [schema],
  );
  record(appDelete.rows[0].total === 0, "lavo_app sem DELETE", `${appDelete.rows[0].total}`);

  const fns = await client.query(
    `select p.proname, p.prosecdef, p.proconfig, r.rolname as owner
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       join pg_roles r on r.oid = p.proowner
      where n.nspname = $1
        and p.proname in ('app_current_tenant', 'app_tenant_snapshot',
                          'app_login_lookup', 'app_quote_tenant_by_token', 'app_signup')
      order by p.proname`,
    [schema],
  );
  const fnMap = new Map(fns.rows.map((row) => [row.proname, row]));
  const definer = ["app_login_lookup", "app_quote_tenant_by_token", "app_signup"];
  const definerOk = definer.every((name) => {
    const row = fnMap.get(name);
    return row && row.prosecdef && row.owner === "lavo_auth" && (row.proconfig || []).some((item) => /search_path=.*pg_temp/i.test(item));
  });
  record(definerOk, "3 SECURITY DEFINER donas de lavo_auth com search_path fixo");

  const invokerOk = ["app_current_tenant", "app_tenant_snapshot"].every((name) => {
    const row = fnMap.get(name);
    return row && !row.prosecdef && (row.proconfig || []).some((item) => /search_path=.*pg_temp/i.test(item));
  });
  record(invokerOk, "funções de RLS são SECURITY INVOKER com search_path fixo");

  const executeOk = await client.query(
    `select has_function_privilege('lavo_app', $1, 'EXECUTE') as login,
            has_function_privilege('lavo_app', $2, 'EXECUTE') as snapshot`,
    [`${schema}.app_login_lookup(text)`, `${schema}.app_tenant_snapshot()`],
  );
  record(executeOk.rows[0].login && executeOk.rows[0].snapshot, "EXECUTE concedido ao lavo_app");

  const compositeFks = await client.query(
    `select count(*)::int as total
       from pg_constraint c
       join pg_class t on t.oid = c.conrelid
       join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = $1 and c.contype = 'f' and array_length(c.conkey, 1) = 2`,
    [schema],
  );
  record(compositeFks.rows[0].total >= 20, "FKs compostas por tenant", `${compositeFks.rows[0].total}`);

  // Garante que o executor consegue vestir lavo_app nas asserções. Superuser
  // já pode; um executor CREATEROLE que criou a role tem ADMIN para conceder.
  const appMembership = await client.query(
    `select current_user as role, pg_has_role(current_user, 'lavo_app', 'MEMBER') as member`,
  );
  if (!appMembership.rows[0].member) {
    try {
      await client.query(`grant lavo_app to ${id(appMembership.rows[0].role)}`);
      record(true, "SET ROLE lavo_app habilitado", "membership concedida ao executor");
    } catch (error) {
      record(false, "SET ROLE lavo_app habilitado", error.message);
    }
  } else {
    record(true, "SET ROLE lavo_app habilitado");
  }

  // ---------------------------------------------------------------------------
  // 3. Seed mínimo de dois tenants
  // ---------------------------------------------------------------------------
  const fixtures = [
    { suffix: "a", number: 1, token: "stage-token-a", email: "stage-a@lavo.test" },
    { suffix: "b", number: 2, token: "stage-token-b", email: "stage-b@lavo.test" },
  ];

  try {
    await client.query("begin");
    await client.query(`set local search_path to ${id(schema)}`);
    await client.query("set local role lavo_migrator");

    for (const f of fixtures) {
      const t = `tnt_stage_${f.suffix}`;
      const u = `usr_stage_${f.suffix}`;
      const c = `cus_stage_${f.suffix}`;
      const s = `site_stage_${f.suffix}`;
      const e = `eqp_stage_${f.suffix}`;
      const svc = `svc_stage_${f.suffix}`;
      const ctr = `ctr_stage_${f.suffix}`;
      const q = `qte_stage_${f.suffix}`;
      const qi = `qti_stage_${f.suffix}`;
      const o = `os_stage_${f.suffix}`;
      const oi = `woi_stage_${f.suffix}`;
      const sth = `sth_stage_${f.suffix}`;
      const sub = `sub_stage_${f.suffix}`;
      const sinv = `sinv_stage_${f.suffix}`;
      const pho = `pho_stage_${f.suffix}`;
      const pay = `pay_stage_${f.suffix}`;
      const apt = `apt_stage_${f.suffix}`;
      const mvi = `mvi_stage_${f.suffix}`;
      const cinv = `cinv_stage_${f.suffix}`;
      const stk = `stk_stage_${f.suffix}`;
      const mov = `mov_stage_${f.suffix}`;
      const exp = `exp_stage_${f.suffix}`;
      const aud = `aud_stage_${f.suffix}`;

      await client.query(`select set_config('app.tenant_id', $1, true)`, [t]);

      const statements = [
        [
          `insert into tenants (id, name, document, phone, email, plan, segments, onboarding_completed, created_at, updated_at)
           values ($1, $2, '', '11999990000', $3, 'essencial', '{estofados}', true, now(), now())
           on conflict (id) do nothing`,
          [t, `Staging ${f.suffix.toUpperCase()}`, f.email],
        ],
        [
          `insert into users (id, tenant_id, name, email, role, phone, password_hash, active, session_version)
           values ($1, $2, $3, $4, 'owner', '11999990000', '!stage-only', true, 0)
           on conflict (id) do nothing`,
          [u, t, `Owner ${f.suffix.toUpperCase()}`, f.email],
        ],
        [
          `insert into customers (id, tenant_id, type, name, document, phone, email, consent_granted, consent_at, created_by)
           values ($1, $2, 'PF', $3, $4, '11999990000', $5, true, now(), $6)
           on conflict (id) do nothing`,
          [c, t, `Cliente ${f.suffix.toUpperCase()}`, `1111111111${f.number}`, `cliente-${f.suffix}@lavo.test`, u],
        ],
        [
          `insert into sites (id, tenant_id, customer_id, label, address_cep, address_street, address_number, address_district, address_city, address_state, is_primary)
           values ($1, $2, $3, 'Matriz', '01310100', 'Av. Paulista', '1000', 'Bela Vista', 'São Paulo', 'SP', true)
           on conflict (id) do nothing`,
          [s, t, c],
        ],
        [
          `insert into equipment (id, tenant_id, customer_id, site_id, type, brand, model, btu, status, created_by)
           values ($1, $2, $3, $4, 'split_hi_wall', 'LG', 'Dual Inverter', 12000, 'ativo', $5)
           on conflict (id) do nothing`,
          [e, t, c, s, u],
        ],
        [
          `insert into service_catalog (id, tenant_id, name, line, category, base_price_cents, unit, estimated_minutes, active)
           values ($1, $2, 'Higienização de split', 'climatizacao', 'higienizacao_ar', 18000, 'un', 90, true)
           on conflict (id) do nothing`,
          [svc, t],
        ],
        [
          `insert into maintenance_contracts (id, tenant_id, customer_id, site_id, code, status, frequency, billing_mode, start_date, end_date, monthly_value_cents, next_visit_at, assignee_id, pmoc_enabled, created_by)
           values ($1, $2, $3, $4, $5, 'ativa', 'mensal', 'mensal', now() - interval '30 days', now() + interval '335 days', 25000, now() + interval '5 days', $6, true, $6)
           on conflict (id) do nothing`,
          [ctr, t, c, s, `CT-000${f.number}`, u],
        ],
        [
          `insert into maintenance_contract_equipment (contract_id, equipment_id, tenant_id)
           values ($1, $2, $3)
           on conflict (contract_id, equipment_id) do nothing`,
          [ctr, e, t],
        ],
        [
          `insert into quotes (id, tenant_id, number, customer_id, line, site_id, status, discount_cents, total_cents, valid_until, public_token, created_by)
           values ($1, $2, $3, $4, 'climatizacao', $5, 'enviado', 0, 18000, now() + interval '15 days', $6, $7)
           on conflict (id) do nothing`,
          [q, t, f.number, c, s, f.token, u],
        ],
        [
          `insert into quote_items (id, tenant_id, quote_id, position, description, service_id, line, category, equipment_id, quantity, unit_price_cents)
           values ($1, $2, $3, 0, 'Higienização', $4, 'climatizacao', 'higienizacao_ar', $5, 1, 18000)
           on conflict (id) do nothing`,
          [qi, t, q, svc, e],
        ],
        [
          `insert into work_orders (id, tenant_id, number, customer_id, quote_id, line, site_id, contract_id, status, deadline, total_cents, assignee_id, created_by, created_via)
           values ($1, $2, $3, $4, $5, 'climatizacao', $6, $7, 'aprovada', now() + interval '7 days', 18000, $8, $8, 'user')
           on conflict (id) do nothing`,
          [o, t, f.number, c, q, s, ctr, u],
        ],
        [
          `insert into work_order_items (id, tenant_id, work_order_id, position, piece, line, services, equipment_id, checklist, measurements, stage, price_cents, assignee_id)
           values ($1, $2, $3, 0, 'Split 12k', 'climatizacao', '{higienizacao_ar}', $4, '[]'::jsonb, '{}'::jsonb, 'recebido', 18000, $5)
           on conflict (id) do nothing`,
          [oi, t, o, e, u],
        ],
        [
          `insert into work_order_stage_history (id, tenant_id, work_order_item_id, stage, actor_id)
           values ($1, $2, $3, 'recebido', $4)
           on conflict (id) do nothing`,
          [sth, t, oi, u],
        ],
        [
          `insert into subscriptions (id, tenant_id, plan, status, cycle_start, cycle_end, provider)
           values ($1, $2, 'essencial', 'trial', now(), now() + interval '14 days', 'manual')
           on conflict (id) do nothing`,
          [sub, t],
        ],
        [
          `insert into subscription_invoices (id, tenant_id, subscription_id, amount_cents, status, due_date)
           values ($1, $2, $3, 0, 'aberta', now() + interval '7 days')
           on conflict (id) do nothing`,
          [sinv, t, sub],
        ],
        [
          `insert into photos (id, tenant_id, work_order_id, kind, key, content_type, size, storage_provider, created_by)
           values ($1, $2, $3, 'antes', $4, 'image/jpeg', 1024, 'seed', $5)
           on conflict (id) do nothing`,
          [pho, t, o, `${t}/work-orders/${o}/${pho}.jpg`, u],
        ],
        [
          `insert into payments (id, tenant_id, work_order_id, amount_cents, method, status, due_date)
           values ($1, $2, $3, 18000, 'pix', 'pendente', now() + interval '7 days')
           on conflict (id) do nothing`,
          [pay, t, o],
        ],
        [
          `insert into appointments (id, tenant_id, work_order_id, type, starts_at, ends_at, assignee_id, contract_id)
           values ($1, $2, $3, 'servico', now() + interval '1 day', now() + interval '1 day 2 hours', $4, $5)
           on conflict (id) do nothing`,
          [apt, t, o, u, ctr],
        ],
        [
          `insert into maintenance_visits (id, tenant_id, contract_id, period_key, due_date, status, work_order_id, appointment_id)
           values ($1, $2, $3, '2026-12', now() + interval '1 day', 'agendada', $4, $5)
           on conflict (id) do nothing`,
          [mvi, t, ctr, o, apt],
        ],
        [
          `insert into contract_invoices (id, tenant_id, contract_id, period_key, amount_cents, due_date, status)
           values ($1, $2, $3, '2026-12', 25000, now() + interval '10 days', 'aberta')
           on conflict (id) do nothing`,
          [cinv, t, ctr],
        ],
        [
          `insert into stock_items (id, tenant_id, name, category, unit, balance, minimum, cost_cents)
           values ($1, $2, 'Detergente', 'insumo', 'L', 10.5, 5, 1900)
           on conflict (id) do nothing`,
          [stk, t],
        ],
        [
          `insert into stock_movements (id, tenant_id, stock_item_id, type, quantity, reason, work_order_id, created_by)
           values ($1, $2, $3, 'entrada', 10.5, 'Compra', $4, $5)
           on conflict (id) do nothing`,
          [mov, t, stk, o, u],
        ],
        [
          `insert into expenses (id, tenant_id, description, category, amount_cents, due_date, paid_at, status)
           values ($1, $2, 'Aluguel', 'Estrutura', 250000, now() - interval '2 days', now() - interval '2 days', 'pago')
           on conflict (id) do nothing`,
          [exp, t],
        ],
        [
          `insert into audit_logs (id, tenant_id, actor_type, actor_id, action, entity, entity_id, after)
           values ($1, $2, 'user', $3, 'tenant.created', 'Tenant', $4, '{}'::jsonb)
           on conflict (id) do nothing`,
          [aud, t, u, t],
        ],
        [
          `insert into lavo_state_tenant (tenant_id, data, updated_at)
           values ($1, '{"stage":true}'::jsonb, now())
           on conflict (tenant_id) do update set data = excluded.data, updated_at = now()`,
          [t],
        ],
      ];

      for (const [sql, params] of statements) {
        if (VERBOSE) console.log(`      ${sql.split("\n")[0]}...`);
        await client.query(sql, params);
      }
    }

    await client.query("commit");
    record(true, "seed de dois tenants", "A e B, ids determinísticos");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    record(false, "seed de dois tenants", error.message);
    return;
  }

  if (DDL_ONLY) {
    isolationSkipped = true;
    note("--ddl-only: o isolamento NÃO foi provado. Rode sem a flag para as asserções de RLS.");
    return;
  }

  // ---------------------------------------------------------------------------
  // 4. Asserções como lavo_app
  // ---------------------------------------------------------------------------
  try {
    await client.query("begin");
    await client.query(`set local search_path to ${id(schema)}`);
    await client.query("set local role lavo_app");
    await client.query("set local statement_timeout = '20000ms'");

    const current = await client.query("select current_user as role, current_setting('app.tenant_id', true) as tenant");
    record(current.rows[0].role === "lavo_app", "SET ROLE lavo_app", current.rows[0].role);

    // 4.1 sem GUC: zero linhas em tudo que o app enxerga
    const zeroWithoutGuc = [];
    for (const table of [...businessTables, "lavo_state_tenant"]) {
      const { rows } = await client.query(`select count(*)::int as n from ${id(table)}`);
      if (rows[0].n !== 0) zeroWithoutGuc.push(`${table}=${rows[0].n}`);
    }
    record(zeroWithoutGuc.length === 0, "sem GUC: todas as tabelas devolvem 0", zeroWithoutGuc.join(", ") || "0");

    // 4.2 leitura por tenant
    for (const f of fixtures) {
      const tenant = `tnt_stage_${f.suffix}`;
      await client.query(`select set_config('app.tenant_id', $1, true)`, [tenant]);

      if (f.suffix === "a") {
        const tenants = await client.query(`select count(*)::int as n, min(id) as id from tenants`);
        record(tenants.rows[0].n === 1 && tenants.rows[0].id === tenant, "A vê só o próprio tenant (tenants)", JSON.stringify(tenants.rows[0]));
      }

      const leaking = [];
      for (const table of businessTables.filter((table) => table !== "tenants")) {
        const { rows } = await client.query(
          `select count(*)::int as n,
                  count(distinct tenant_id)::int as tenants,
                  count(*) filter (where tenant_id <> $1)::int as other
             from ${id(table)}`,
          [tenant],
        );
        if (rows[0].n < 1 || rows[0].tenants !== 1 || rows[0].other !== 0) {
          leaking.push(`${table}=${JSON.stringify(rows[0])}`);
        }
      }
      record(leaking.length === 0, `${f.suffix.toUpperCase()} lê apenas o próprio tenant`, leaking.join(", ") || "1 tenant por tabela");

      const mirror = await client.query(`select tenant_id from lavo_state_tenant`);
      record(mirror.rowCount === 1 && mirror.rows[0].tenant_id === tenant, `${f.suffix.toUpperCase()} vê só o espelho próprio`);
    }

    // 4.3 insert cruzado negado (tenant B com GUC A)
    await client.query(`select set_config('app.tenant_id', 'tnt_stage_a', true)`);
    await expectError(
      "insert cruzado negado (RLS)",
      `insert into customers (id, tenant_id, name, phone, created_by)
       values ('cus_stage_evil', 'tnt_stage_b', 'Evil', '11999990000', 'usr_stage_b')`,
      ["42501"],
    );

    // 4.4 FK composta negada (tenant A apontando cliente de B)
    await expectError(
      "FK composta nega vínculo cruzado",
      `insert into quotes (id, tenant_id, number, customer_id, valid_until, public_token, created_by)
       values ('qte_stage_evil', 'tnt_stage_a', 999, 'cus_stage_b', now() + interval '1 day', 'stage-token-evil', 'usr_stage_a')`,
      ["23503"],
    );

    // 4.5 update/delete de outro tenant e grants de escrita negados
    const updateB = await client.query(`update customers set name = 'hacked' where id = 'cus_stage_b'`);
    record(updateB.rowCount === 0, "A não atualiza linha de B", `rowCount=${updateB.rowCount}`);

    await expectError("DELETE negado ao app", `delete from customers where id = 'cus_stage_a'`, ["42501"]);
    await expectError("UPDATE de auditoria negado", `update audit_logs set action = 'x' where id = 'aud_stage_a'`, ["42501"]);
    await expectError("lavo_state inacessível ao app", `select count(*) from lavo_state`, ["42501"]);
    await expectError("lavo_migration_runs inacessível ao app", `select count(*) from lavo_migration_runs`, ["42501"]);

    // 4.6 login por e-mail (global) e token público
    const loginA = await client.query(`select * from app_login_lookup('stage-a@lavo.test')`);
    record(
      loginA.rowCount === 1 &&
        loginA.rows[0].tenant_id === "tnt_stage_a" &&
        Object.keys(loginA.rows[0]).sort().join(",") === "active,id,password_hash,role,session_version,tenant_id",
      "login devolve só o mínimo para o e-mail de A",
      loginA.rows[0] ? loginA.rows[0].tenant_id : "0 linhas",
    );
    const loginB = await client.query(`select tenant_id from app_login_lookup('stage-b@lavo.test')`);
    record(loginB.rowCount === 1 && loginB.rows[0].tenant_id === "tnt_stage_b", "login resolve B pelo e-mail (global)");
    const loginNone = await client.query(`select * from app_login_lookup('nobody@lavo.test')`);
    record(loginNone.rowCount === 0, "login não inventa usuário");

    const tokenA = await client.query(`select app_quote_tenant_by_token('stage-token-a') as tenant`);
    const tokenNone = await client.query(`select app_quote_tenant_by_token('stage-token-nope') as tenant`);
    record(
      tokenA.rows[0].tenant === "tnt_stage_a" && tokenNone.rows[0].tenant === null,
      "token público resolve o tenant dono",
    );

    // 4.7 snapshot por tenant
    await client.query(`select set_config('app.tenant_id', '', true)`);
    const empty = await client.query(`select app_tenant_snapshot() as data`);
    const emptyData = empty.rows[0].data;
    record(
      emptyData.tenants.length === 0 && emptyData.customers.length === 0 && emptyData.workOrders.length === 0,
      "snapshot sem GUC devolve arrays vazios",
    );

    for (const f of fixtures) {
      const tenant = `tnt_stage_${f.suffix}`;
      await client.query(`select set_config('app.tenant_id', $1, true)`, [tenant]);
      const { rows } = await client.query(`select app_tenant_snapshot() as data`);
      const data = rows[0].data;
      const expected = 1;
      const checks = [
        data.tenants.length === expected && data.tenants[0].id === tenant,
        data.users.length === expected,
        data.customers.length === expected && data.customers[0].id === `cus_stage_${f.suffix}`,
        data.sites.length === expected,
        data.equipment.length === expected,
        data.catalog.length === expected,
        data.quotes.length === expected && data.quotes[0].items.length === 1,
        data.workOrders.length === expected && data.workOrders[0].items.length === 1,
        data.workOrders[0].items[0].stageHistory.length === 1,
        data.workOrders[0].items[0].stageHistory[0].by === `usr_stage_${f.suffix}`,
        data.maintenanceContracts.length === expected,
        data.maintenanceContractEquipment.length === expected,
        data.maintenanceVisits.length === expected,
        data.contractInvoices.length === expected,
        data.photos.length === expected,
        data.payments.length === expected,
        data.appointments.length === expected,
        data.stockItems.length === expected,
        data.stockMovements.length === expected,
        data.expenses.length === expected,
        data.subscriptions.length === expected && data.subscriptions[0].invoices.length === 1,
        data.auditLogs.length === expected,
      ];
      const other = f.suffix === "a" ? "b" : "a";
      const text = JSON.stringify(data);
      checks.push(
        !text.includes(`tnt_stage_${other}`) &&
          !text.includes(`cus_stage_${other}`) &&
          !text.includes(`stage-${other}@lavo.test`),
      );
      record(
        checks.every(Boolean),
        `snapshot de ${f.suffix.toUpperCase()} contém só as coleções do tenant`,
        `len=${text.length} bytes`,
      );
    }

    // 4.8 signup: e-mail duplicado falha; tenant novo nasce e é visível pelo GUC
    await client.query(`select set_config('app.tenant_id', 'tnt_stage_a', true)`);
    await expectError(
      "signup recusa e-mail duplicado",
      `select app_signup('tnt_stage_dup', 'usr_stage_dup', 'sub_stage_dup', 'aud_stage_dup',
                         'Dup', '', '11999990000', 'Dup', 'stage-a@lavo.test', '!stage-only')`,
      ["23505"],
    );

    await client.query("savepoint signup_ok");
    await client.query(
      `select app_signup('tnt_stage_c', 'usr_stage_c', 'sub_stage_c', 'aud_stage_c',
                         'Stage C', '', '11999990000', 'Owner C', 'stage-c@lavo.test', '!stage-only')`,
    );
    await client.query(`select set_config('app.tenant_id', 'tnt_stage_c', true)`);
    const created = await client.query(
      `select (select count(*)::int from tenants) as tenants,
              (select count(*)::int from subscriptions) as subs`,
    );
    record(
      created.rows[0].tenants === 1 && created.rows[0].subs === 1,
      "signup cria tenant + assinatura visíveis no próprio GUC",
      JSON.stringify(created.rows[0]),
    );
    await client.query("rollback to savepoint signup_ok");

    await client.query("rollback");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    record(false, "asserções de isolamento", error.message);
    if (error.hint) note(error.hint);
  }

  // ---------------------------------------------------------------------------
  // 5. Contagens finais (como dono)
  // ---------------------------------------------------------------------------
  try {
    await client.query("begin");
    await client.query("set local role lavo_migrator");
    const counts = await client.query(
      `select 'customers' as tabela, count(*)::int as total from ${id(schema)}.customers
       union all select 'quotes', count(*)::int from ${id(schema)}.quotes
       union all select 'work_orders', count(*)::int from ${id(schema)}.work_orders
       union all select 'work_order_items', count(*)::int from ${id(schema)}.work_order_items
       union all select 'photos', count(*)::int from ${id(schema)}.photos
       union all select 'audit_logs', count(*)::int from ${id(schema)}.audit_logs
       order by tabela`,
    );
    note(`Contagens: ${counts.rows.map((row) => `${row.tabela}=${row.total}`).join(", ")}`);
    await client.query("rollback");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    note(`Contagens finais indisponíveis: ${error.message}`);
  }
}

async function expectError(name, sql, expectedCodes) {
  await client.query("savepoint expected_error");
  try {
    await client.query(sql);
    record(false, name, "operação passou (deveria falhar)");
  } catch (error) {
    const ok = expectedCodes.includes(error.code);
    record(ok, name, `erro ${error.code || "?"}${ok ? "" : ` (esperado ${expectedCodes.join("/")})`}`);
  } finally {
    await client.query("rollback to savepoint expected_error");
  }
}

try {
  await main();
} finally {
  await client.end().catch(() => {});
}

if (isolationSkipped) {
  console.log(
    `\nDDL + SEED OK — ${results.length - failures}/${results.length} checagens de catálogo; ` +
      "isolamento NÃO provado (--ddl-only).",
  );
} else {
  console.log(`\n${failures === 0 ? "APROVADO" : "REPROVADO"} — ${results.length - failures}/${results.length} checagens.`);
}
if (failures > 0) {
  console.error(`${failures} falha(s). Nada foi executado fora do banco de staging.`);
  process.exit(1);
}
