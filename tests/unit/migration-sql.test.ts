// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Contrato estático da 0002_relacional.
 *
 * Não substitui o harness com Postgres: prova que o arquivo versionado tem as
 * proteções mínimas e não regride (RLS, policy por comando, grants, definer).
 * O teste de isolamento de verdade é `scripts/stage-relacional.mjs`.
 */

const SQL_PATH = path.resolve(process.cwd(), "prisma/migrations/0002_relacional/migration.sql");
const RAW = readFileSync(SQL_PATH, "utf8");

/** Remove comentários para não confundir exemplos com DDL executável. */
function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--.*$/gm, " ");
}

const SQL = stripComments(RAW);
const BODY = SQL.replace(/\r\n/g, "\n");

const BUSINESS_TABLES = [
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
] as const;

const CONTROL_TABLES = ["lavo_meta", "lavo_state_tenant", "lavo_migration_runs", "lavo_state"] as const;
const TENANT_TABLES = BUSINESS_TABLES.filter((table) => table !== "tenants");

type ParsedTable = { name: string; body: string };

function parseTables(sql: string): Map<string, ParsedTable> {
  const result = new Map<string, ParsedTable>();
  const header = /create\s+table\s+if\s+not\s+exists\s+([a-z_][a-z0-9_]*)\s*\(/gi;
  for (const match of sql.matchAll(header)) {
    const name = match[1]!;
    const open = (match.index ?? 0) + match[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let i = open; i < sql.length; i += 1) {
      if (sql[i] === "(") depth += 1;
      else if (sql[i] === ")") {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close < 0) throw new Error(`Parênteses não fechados na tabela ${name}`);
    result.set(name, { name, body: sql.slice(open + 1, close) });
  }
  return result;
}

const TABLES = parseTables(BODY);

function tableBody(name: string): string {
  const table = TABLES.get(name);
  if (!table) throw new Error(`Tabela ${name} não encontrada na 0002`);
  return table.body;
}

function statements(sql: string): string[] {
  return sql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

type Policy = { name: string; table: string; command: string };

function parsePolicies(sql: string): Policy[] {
  const pattern =
    /create\s+policy\s+([a-z_][a-z0-9_]*)\s+on\s+([a-z_][a-z0-9_]*)\s+for\s+(select|insert|update|delete)\s+to\s+lavo_app/gi;
  return [...sql.matchAll(pattern)].map((match) => ({
    name: match[1]!,
    table: match[2]!,
    command: match[3]!.toLowerCase(),
  }));
}

const POLICIES = parsePolicies(BODY);

type FunctionDef = { name: string; args: string; header: string };

function parseFunctions(sql: string): FunctionDef[] {
  const pattern =
    /create\s+(?:or\s+replace\s+)?function\s+([a-z_][a-z0-9_]*)\s*\(([^)]*)\)([\s\S]*?)\bas\s+\$\$/gi;
  return [...sql.matchAll(pattern)].map((match) => ({
    name: match[1]!,
    args: match[2]!,
    header: match[3]!,
  }));
}

const FUNCTIONS = parseFunctions(BODY);

function firstColumn(list: string): string {
  return list
    .split(",")[0]!
    .trim()
    .split(/\s+/)[0]!
    .replaceAll('"', "")
    .toLowerCase();
}

describe("0002_relacional · estrutura", () => {
  it("declara as 24 tabelas de negócio e as 4 de controle", () => {
    expect([...TABLES.keys()].sort()).toEqual([...BUSINESS_TABLES, ...CONTROL_TABLES].sort());
    expect(TABLES.size).toBe(28);
  });

  it("usa create table if not exists em todas as tabelas (idempotência)", () => {
    const bare = [...BODY.matchAll(/create\s+table\s+(?!if\s+not\s+exists)/gi)];
    expect(bare).toHaveLength(0);
  });

  it("mantém a guarda de baseline no topo", () => {
    expect(RAW).toMatch(/aplicar em banco novo/i);
    expect(RAW).toMatch(/public\.customers/);
    expect(RAW).toMatch(/parar/i);
    expect(RAW).toMatch(/0001_init/i);
  });

  it("não usa UUID: IDs continuam TEXT", () => {
    expect(BODY).not.toMatch(/\buuid\b/i);
  });

  it("toda tabela de negócio tem tenant_id NOT NULL (exceto a raiz)", () => {
    for (const table of TENANT_TABLES) {
      expect(tableBody(table), table).toMatch(/(^|\n)\s*tenant_id\s+text\s+not\s+null/i);
    }
    expect(tableBody("tenants")).not.toMatch(/(^|\n)\s*tenant_id\s+text/i);
  });

  it("toda tabela de negócio tem created_at com timezone", () => {
    for (const table of BUSINESS_TABLES) {
      expect(tableBody(table), table).toMatch(/(^|\n)\s*created_at\s+timestamptz\(3\)\s+not\s+null/i);
    }
  });
});

describe("0002_relacional · RLS", () => {
  it("liga e força RLS em toda tabela de negócio e no espelho", () => {
    for (const table of [...BUSINESS_TABLES, "lavo_state_tenant"]) {
      expect(BODY, table).toMatch(
        new RegExp(`alter\\s+table\\s+${table}\\s+enable\\s+row\\s+level\\s+security`, "i"),
      );
      expect(BODY, table).toMatch(
        new RegExp(`alter\\s+table\\s+${table}\\s+force\\s+row\\s+level\\s+security`, "i"),
      );
    }
  });

  it("não liga RLS em lavo_meta (metadado global sem tenant)", () => {
    expect(BODY).not.toMatch(/alter\s+table\s+lavo_meta\s+enable\s+row\s+level\s+security/i);
  });

  it("tem policy por comando, sem FOR ALL", () => {
    expect(BODY).not.toMatch(/create\s+policy[\s\S]*?\bfor\s+all\b/i);
    expect(POLICIES).toHaveLength(99);

    const commands = new Map<string, Set<string>>();
    for (const policy of POLICIES) {
      const set = commands.get(policy.table) ?? new Set<string>();
      set.add(policy.command);
      commands.set(policy.table, set);
    }

    for (const table of BUSINESS_TABLES) {
      const expected =
        table === "tenants"
          ? ["delete", "select", "update"]
          : ["delete", "insert", "select", "update"];
      const actual = commands.get(table);
      expect(actual, table).toBeDefined();
      expect([...actual!].sort(), table).toEqual(expected);
    }

    expect([...commands.get("lavo_state_tenant")!].sort()).toEqual([
      "delete",
      "insert",
      "select",
      "update",
    ]);
    expect(commands.has("lavo_state")).toBe(false);
    expect(commands.has("lavo_migration_runs")).toBe(false);
    expect(commands.has("lavo_meta")).toBe(false);
  });

  it("cada policy é dropada antes de ser criada", () => {
    const drops = new Set(
      [...BODY.matchAll(/drop\s+policy\s+if\s+exists\s+([a-z_][a-z0-9_]*)/gi)].map((match) =>
        match[1]!,
      ),
    );
    expect(drops.size).toBe(99);
    for (const policy of POLICIES) {
      expect(drops.has(policy.name), policy.name).toBe(true);
    }
  });

  it("select/insert/update usam app_current_tenant() e insert/update têm WITH CHECK", () => {
    const byName = new Map(
      statements(BODY)
        .filter((statement) => /^create\s+policy\b/i.test(statement))
        .map((statement) => {
          const match = /create\s+policy\s+([a-z_][a-z0-9_]*)/i.exec(statement);
          return [match?.[1] ?? "", statement.replace(/\s+/g, " ")] as const;
        }),
    );

    for (const policy of POLICIES) {
      const statement = byName.get(policy.name);
      expect(statement, policy.name).toBeDefined();

      if (policy.command === "delete") {
        expect(statement, policy.name).toMatch(/using\s*\(\s*false\s*\)/i);
        continue;
      }

      expect(statement, policy.name).toMatch(/app_current_tenant\(\)/i);

      if (policy.table === "tenants") {
        expect(statement, policy.name).toMatch(/\bid\s*=\s*(public\.)?app_current_tenant\(\)/i);
      } else {
        expect(statement, policy.name).toMatch(/\btenant_id\s*=\s*(public\.)?app_current_tenant\(\)/i);
      }

      if (policy.command === "insert" || policy.command === "update") {
        expect(statement, policy.name).toMatch(/with\s+check\s*\(/i);
      }
    }

    expect(POLICIES.filter((policy) => policy.command === "delete")).toHaveLength(25);
  });
});

describe("0002_relacional · grants", () => {
  it("não concede DELETE nem ALL ao lavo_app", () => {
    const grants = statements(BODY).filter((statement) => /^grant\b/i.test(statement));
    expect(grants.length).toBeGreaterThan(0);

    for (const grant of grants) {
      expect(grant, grant).not.toMatch(/\bdelete\b/i);
      if (/lavo_app/i.test(grant)) {
        expect(grant, grant).not.toMatch(/\ball\b/i);
      }
    }
  });

  it("revoga DELETE de todas as tabelas como defesa em profundidade", () => {
    expect(BODY).toMatch(
      /revoke\s+delete\s+on\s+all\s+tables\s+in\s+schema\s+public\s+from\s+lavo_app/i,
    );
  });

  it("não concede nada a anon/authenticated", () => {
    const grants = statements(BODY).filter((statement) => /^grant\b/i.test(statement));
    for (const grant of grants) {
      expect(grant).not.toMatch(/\b(anon|authenticated)\b/i);
    }
    expect(BODY).toMatch(/revoke\s+all\s+on\s+all\s+tables\s+in\s+schema\s+public\s+from\s+anon/i);
    expect(BODY).toMatch(
      /revoke\s+all\s+on\s+all\s+tables\s+in\s+schema\s+public\s+from\s+authenticated/i,
    );
  });

  it("dá ao app SELECT/INSERT/UPDATE nas tabelas mutáveis e só SELECT/INSERT nas append-only", () => {
    const appGrant = statements(BODY).find(
      (statement) => /^grant\b/i.test(statement) && /lavo_state_tenant/i.test(statement),
    );
    expect(appGrant).toMatch(/select\s*,\s*insert\s*,\s*update/i);

    for (const appendOnly of ["audit_logs", "work_order_stage_history", "stock_movements"]) {
      const statement = statements(BODY).find(
        (candidate) =>
          /^grant\b/i.test(candidate) && new RegExp(`\\b${appendOnly}\\b`).test(candidate),
      );
      expect(statement, appendOnly).toMatch(/select\s*,\s*insert/i);
      expect(statement, appendOnly).not.toMatch(/\bupdate\b/i);
    }
  });
});

describe("0002_relacional · funções SECURITY DEFINER", () => {
  it("declara as cinco funções app_* e as duas funções de trigger", () => {
    expect(FUNCTIONS.map((fn) => fn.name).sort()).toEqual([
      "app_current_tenant",
      "app_login_lookup",
      "app_quote_tenant_by_token",
      "app_signup",
      "app_tenant_snapshot",
      "forbid_mutation",
      "set_updated_at",
    ]);
    expect(FUNCTIONS.filter((fn) => fn.name.startsWith("app_"))).toHaveLength(5);
  });

  it("toda SECURITY DEFINER tem search_path fixo com pg_catalog, public e pg_temp", () => {
    const definers = FUNCTIONS.filter((fn) => /security\s+definer/i.test(fn.header));
    expect(definers.map((fn) => fn.name).sort()).toEqual([
      "app_login_lookup",
      "app_quote_tenant_by_token",
      "app_signup",
    ]);

    for (const fn of definers) {
      expect(fn.header, fn.name).toMatch(
        /set\s+search_path\s*=\s*pg_catalog\s*,\s*public\s*,\s*pg_temp/i,
      );
      expect(BODY, fn.name).toMatch(
        new RegExp(`revoke\\s+all\\s+on\\s+function\\s+${fn.name}\\s*\\(`, "i"),
      );
      expect(BODY, fn.name).toMatch(
        new RegExp(`grant\\s+execute\\s+on\\s+function\\s+${fn.name}\\s*\\(`, "i"),
      );
      expect(BODY, fn.name).toMatch(
        new RegExp(`alter\\s+function\\s+${fn.name}\\s*\\([\\s\\S]*?\\)\\s+owner\\s+to\\s+lavo_auth`, "i"),
      );
    }
  });

  it("as funções de RLS ficam SECURITY INVOKER", () => {
    for (const name of ["app_current_tenant", "app_tenant_snapshot"]) {
      const fn = FUNCTIONS.find((candidate) => candidate.name === name);
      expect(fn, name).toBeDefined();
      expect(fn!.header, name).toMatch(/security\s+invoker/i);
      expect(fn!.header, name).not.toMatch(/security\s+definer/i);
    }
  });
});

describe("0002_relacional · credenciais e roles", () => {
  it("não contém service_role", () => {
    expect(RAW).not.toMatch(/service_role/i);
  });

  it("não cria senha, identificação por senha ou senha criptografada", () => {
    expect(BODY).not.toMatch(/\bpassword\s+'/i);
    expect(BODY).not.toMatch(/\bidentified\s+by\b/i);
    expect(BODY).not.toMatch(/\bencrypted\s+password\b/i);
  });

  it("só roles NOLOGIN podem ter BYPASSRLS", () => {
    const roleStatements = [
      ...BODY.matchAll(/(?:create|alter)\s+role\s+([a-z_][a-z0-9_]*)([\s\S]*?);/gi),
    ];

    expect(roleStatements.length).toBeGreaterThan(0);
    for (const match of roleStatements) {
      const role = match[1]!;
      const body = match[2]!;
      if (/\bbypassrls\b/i.test(body)) {
        expect(body, role).toMatch(/\bnologin\b/i);
      }
    }
  });

  it("lavo_app é login sem superuser e sem bypass; migrator/auth são nologin com bypass", () => {
    const roleStatements = new Map(
      [...BODY.matchAll(/(?:create|alter)\s+role\s+([a-z_][a-z0-9_]*)([\s\S]*?);/gi)].map(
        (match) => [match[1]!, match[2]!] as const,
      ),
    );

    const app = roleStatements.get("lavo_app");
    expect(app, "lavo_app").toBeDefined();
    expect(app!).toMatch(/\blogin\b/i);
    expect(app!).toMatch(/\bnosuperuser\b/i);
    expect(app!).toMatch(/\bnobypassrls\b/i);

    for (const role of ["lavo_migrator", "lavo_auth"]) {
      const body = roleStatements.get(role);
      expect(body, role).toBeDefined();
      expect(body!).toMatch(/\bnologin\b/i);
      expect(body!).toMatch(/\bbypassrls\b/i);
    }
  });
});

describe("0002_relacional · índices e FKs", () => {
  it("toda tabela com tenant_id tem índice com tenant_id na frente", () => {
    const indexed = new Set<string>();

    const indexPattern =
      /create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[a-z_][a-z0-9_]*\s+on\s+([a-z_][a-z0-9_]*)\s*(?:using\s+[a-z]+\s*)?\(([^)]*)\)/gi;
    for (const match of BODY.matchAll(indexPattern)) {
      if (firstColumn(match[2]!) === "tenant_id") indexed.add(match[1]!);
    }

    for (const [name, table] of TABLES) {
      for (const match of table.body.matchAll(/(?:constraint\s+[a-z_][a-z0-9_]*\s+)?unique\s*\(([^)]*)\)/gi)) {
        if (firstColumn(match[1]!) === "tenant_id") indexed.add(name);
      }
      for (const match of table.body.matchAll(/primary\s+key\s*\(([^)]*)\)/gi)) {
        if (firstColumn(match[1]!) === "tenant_id") indexed.add(name);
      }
      if (/(^|\n)\s*tenant_id\s+text\s+primary\s+key/i.test(table.body)) indexed.add(name);
    }

    for (const table of TENANT_TABLES) {
      expect(indexed.has(table), `${table}: índice sem tenant_id na frente`).toBe(true);
    }
    expect(indexed.has("lavo_state_tenant"), "lavo_state_tenant").toBe(true);
  });

  it("tem FKs compostas por (id_do_pai, tenant_id)", () => {
    const composite = [...BODY.matchAll(
      /foreign\s+key\s*\(\s*([a-z_][a-z0-9_]*)\s*,\s*tenant_id\s*\)\s*references\s+([a-z_][a-z0-9_]*)\s*\(\s*id\s*,\s*tenant_id\s*\)/gi,
    )];
    expect(composite.length).toBeGreaterThanOrEqual(20);

    const parents = new Set(composite.map((match) => match[2]!));
    for (const parent of [
      "users",
      "customers",
      "sites",
      "equipment",
      "service_catalog",
      "quotes",
      "work_orders",
      "work_order_items",
      "maintenance_contracts",
      "appointments",
      "subscriptions",
      "stock_items",
    ]) {
      expect(parents.has(parent), parent).toBe(true);
    }
  });

  it("as FKs têm ação ON DELETE explícita", () => {
    const references = [
      ...BODY.matchAll(
        /references\s+[a-z_][a-z0-9_]*\s*\([^)]*\)(?:\s+on\s+delete\s+(?:restrict|cascade|set\s+null|set\s+default|no\s+action))?/gi,
      ),
    ];
    expect(references.length).toBeGreaterThan(0);

    for (const match of references) {
      expect(match[0], match[0]).toMatch(
        /\bon\s+delete\s+(restrict|cascade|set\s+null|set\s+default|no\s+action)\b/i,
      );
    }
  });
});
