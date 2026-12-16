// @vitest-environment node
/**
 * Integração do store relacional no staging local.
 *
 * Só roda com opt-in explícito e contra 127.0.0.1:
 *   $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
 *   $env:LAVO_RELATIONAL_STAGING="1"
 *   npx vitest run tests/integration/relational-store.test.ts
 *
 * O teste cria DOIS tenants sintéticos via app_signup, exercita diff/espelho,
 * prova A/B como `lavo_app` e remove tudo ao final. Nenhum dado real é lido
 * para dentro do repo e nenhum DDL é executado.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import type { DatabaseShape } from "@/domain/entities";
import { createSeedDatabase } from "@/server/db/seed";
import { compareTenantRows, diffTenant } from "@/server/db/relational/diff";
import { buildTenantRows, stableStringify } from "@/server/db/relational/rows";
import { hashCanonical } from "@/server/db/relational/canonical";
import { activeTenantSlice } from "@/server/db/relational/slice";

const stageUrl = process.env.LAVO_STAGE_DATABASE_URL;
const enabled = process.env.LAVO_RELATIONAL_STAGING === "1" && Boolean(stageUrl);

function appUrl(postgresUrl: string): string {
  const parsed = new URL(postgresUrl);
  parsed.username = "lavo_app";
  parsed.password = "";
  return parsed.toString();
}

describe.skipIf(!enabled)("store relacional no staging local", () => {
  const suffix = randomUUID().slice(0, 8);
  const emailA = `store-a-${suffix}@lavo.test`;
  const emailB = `store-b-${suffix}@lavo.test`;
  const passwordHash = "scrypt$16384$8$1$fixture$fixture";

  let admin: Client;
  let store: typeof import("@/server/db/store");
  let bootstrap: typeof import("@/server/db/bootstrap");
  let clientModule: typeof import("@/server/db/relational/client");
  let writer: typeof import("@/server/db/relational/writer");

  let tenantA = "";
  let tenantB = "";
  let userA = "";
  let userB = "";
  const originalEnv = {
    LAVO_DB_PROVIDER: process.env.LAVO_DB_PROVIDER,
    LAVO_TEST_DB: process.env.LAVO_TEST_DB,
    LAVO_DB_SSL: process.env.LAVO_DB_SSL,
    LAVO_RELATIONAL_VERIFY: process.env.LAVO_RELATIONAL_VERIFY,
    LAVO_REQUIRE_RLS_ROLE: process.env.LAVO_REQUIRE_RLS_ROLE,
    LAVO_RELATIONAL_DATABASE_URL: process.env.LAVO_RELATIONAL_DATABASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
  };

  beforeAll(async () => {
    process.env.LAVO_DB_PROVIDER = "relational";
    process.env.LAVO_TEST_DB = "1";
    process.env.LAVO_DB_SSL = "disable";
    process.env.LAVO_RELATIONAL_VERIFY = "1";
    process.env.LAVO_REQUIRE_RLS_ROLE = "1";
    process.env.LAVO_RELATIONAL_DATABASE_URL = appUrl(stageUrl!);
    process.env.DATABASE_URL = appUrl(stageUrl!);

    admin = new Client({
      connectionString: stageUrl!,
      ssl: process.env.LAVO_STAGE_SSL === "disable" ? false : { rejectUnauthorized: false },
    });
    await admin.connect();

    store = await import("@/server/db/store");
    bootstrap = await import("@/server/db/bootstrap");
    clientModule = await import("@/server/db/relational/client");
    writer = await import("@/server/db/relational/writer");

    const signupA = await bootstrap.signUpTenant({
      company: `Store A ${suffix}`,
      phone: "+5511999990001",
      name: `Owner A ${suffix}`,
      email: emailA,
      passwordHash,
    });
    const signupB = await bootstrap.signUpTenant({
      company: `Store B ${suffix}`,
      phone: "+5511999990002",
      name: `Owner B ${suffix}`,
      email: emailB,
      passwordHash,
    });
    tenantA = signupA.tenantId;
    tenantB = signupB.tenantId;
    userA = signupA.userId;
    userB = signupB.userId;
  });

  afterAll(async () => {
    if (admin && (tenantA || tenantB)) {
      const tables = [
        "audit_logs",
        "stock_movements",
        "expenses",
        "contract_invoices",
        "maintenance_visits",
        "appointments",
        "payments",
        "photos",
        "subscription_invoices",
        "subscriptions",
        "work_order_stage_history",
        "work_order_items",
        "work_orders",
        "quote_items",
        "quotes",
        "maintenance_contract_equipment",
        "maintenance_contracts",
        "service_catalog",
        "equipment",
        "sites",
        "customers",
        "stock_movements",
        "stock_items",
        "users",
        "lavo_state_tenant",
      ];
      try {
        await admin.query("begin");
        for (const table of tables) {
          await admin.query(`delete from public."${table}" where tenant_id = any($1::text[])`, [
            [tenantA, tenantB].filter(Boolean),
          ]);
        }
        await admin.query(`delete from public."tenants" where id = any($1::text[])`, [
          [tenantA, tenantB].filter(Boolean),
        ]);
        await admin.query("commit");
      } catch (error) {
        await admin.query("rollback").catch(() => undefined);
        console.error("[relational-store-test] limpeza falhou", error);
      }
    }
    await clientModule?.closeRelationalPool().catch(() => undefined);
    await admin?.end().catch(() => undefined);

    // Não deixa env de staging vazar para outro arquivo de teste no mesmo worker.
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("cria tenants sintéticos isolados via app_signup", async () => {
    expect(tenantA).not.toBe(tenantB);
    const snapshotA = await store.readDbForTenant(tenantA);
    const snapshotB = await store.readDbForTenant(tenantB);
    expect(snapshotA.tenants.map((entry) => entry.id)).toEqual([tenantA]);
    expect(snapshotB.tenants.map((entry) => entry.id)).toEqual([tenantB]);
    expect(snapshotA.users.some((entry) => entry.id === userB)).toBe(false);
    expect(snapshotB.users.some((entry) => entry.id === userA)).toBe(false);
  });

  it("grava por diff, mantém o espelho e bate o checksum das linhas", async () => {
    const before = await store.readDbForTenant(tenantA);
    const now = new Date().toISOString();
    const customerId = `cus_store_${suffix}`;
    const siteId = `site_store_${suffix}`;
    const auditId = `aud_store_${suffix}`;

    const expected: DatabaseShape = structuredClone(before);
    const tenant = expected.tenants.find((entry) => entry.id === tenantA)!;
    tenant.name = `Store A ${suffix} atualizado`;
    tenant.onboardingCompleted = true;
    expected.customers.push({
      id: customerId,
      tenantId: tenantA,
      type: "PF",
      name: "Cliente Sintético",
      phone: "+5511988880001",
      consent: { granted: true, at: now, source: "teste" },
      address: {
        cep: "01001-000",
        street: "Praça da Sé",
        number: "1",
        district: "Sé",
        city: "São Paulo",
        state: "SP",
      },
      createdAt: now,
      updatedAt: now,
      createdBy: userA,
    });
    expected.sites.push({
      id: siteId,
      tenantId: tenantA,
      customerId,
      label: "Endereço principal",
      address: {
        cep: "01001-000",
        street: "Praça da Sé",
        number: "1",
        district: "Sé",
        city: "São Paulo",
        state: "SP",
      },
      isPrimary: true,
      createdAt: now,
      updatedAt: now,
    });
    expected.auditLogs.push({
      id: auditId,
      tenantId: tenantA,
      actorId: userA,
      action: "customer.created",
      entity: "Customer",
      entityId: customerId,
      after: { name: "Cliente Sintético" },
      createdAt: now,
    });

    await store.mutateDbForTenant(tenantA, (db) => {
      const tenantRow = db.tenants.find((entry) => entry.id === tenantA)!;
      tenantRow.name = `Store A ${suffix} atualizado`;
      tenantRow.onboardingCompleted = true;
      db.customers.push({
        id: customerId,
        tenantId: tenantA,
        type: "PF",
        name: "Cliente Sintético",
        phone: "+5511988880001",
        consent: { granted: true, at: now, source: "teste" },
        address: {
          cep: "01001-000",
          street: "Praça da Sé",
          number: "1",
          district: "Sé",
          city: "São Paulo",
          state: "SP",
        },
        createdAt: now,
        updatedAt: now,
        createdBy: userA,
      });
      db.sites.push({
        id: siteId,
        tenantId: tenantA,
        customerId,
        label: "Endereço principal",
        address: {
          cep: "01001-000",
          street: "Praça da Sé",
          number: "1",
          district: "Sé",
          city: "São Paulo",
          state: "SP",
        },
        isPrimary: true,
        createdAt: now,
        updatedAt: now,
      });
      db.auditLogs.push({
        id: auditId,
        tenantId: tenantA,
        actorId: userA,
        action: "customer.created",
        entity: "Customer",
        entityId: customerId,
        after: { name: "Cliente Sintético" },
        createdAt: now,
      });
    });

    const after = await store.readDbForTenant(tenantA);
    expect(compareTenantRows(expected, after, tenantA)).toEqual([]);

    const expectedHash = hashCanonical(buildTenantRows(activeTenantSlice(expected), tenantA));
    const afterHash = hashCanonical(buildTenantRows(after, tenantA));
    expect(afterHash).toBe(expectedHash);

    const mirror = await clientModule.withTenant(tenantA, (client) =>
      writer.readTenantMirror(client, tenantA),
    );
    expect(mirror).not.toBeNull();
    expect(mirror!.customers.some((entry) => entry.id === customerId)).toBe(true);
    expect(mirror!.tenants[0]?.id).toBe(tenantA);

    // B continua intacto.
    const snapshotB = await store.readDbForTenant(tenantB);
    expect(snapshotB.customers.some((entry) => entry.id === customerId)).toBe(false);
    expect(snapshotB.tenants[0]?.name).toBe(`Store B ${suffix}`);
  });

  it("soft delete por remoção do array: snapshot exclui, espelho preserva", async () => {
    const customerId = `cus_store_del_${suffix}`;
    const now = new Date().toISOString();

    await store.mutateDbForTenant(tenantA, (db) => {
      db.customers.push({
        id: customerId,
        tenantId: tenantA,
        type: "PF",
        name: "Cliente Removível",
        phone: "+5511977770001",
        consent: { granted: false },
        createdAt: now,
        updatedAt: now,
        createdBy: userA,
      });
    });

    const withCustomer = await store.readDbForTenant(tenantA);
    expect(withCustomer.customers.some((entry) => entry.id === customerId)).toBe(true);

    await store.mutateDbForTenant(tenantA, (db) => {
      db.customers = db.customers.filter((entry) => entry.id !== customerId);
    });

    const after = await store.readDbForTenant(tenantA);
    expect(after.customers.some((entry) => entry.id === customerId)).toBe(false);

    const mirror = await clientModule.withTenant(tenantA, (client) =>
      writer.readTenantMirror(client, tenantA),
    );
    const removed = mirror!.customers.find((entry) => entry.id === customerId) as
      | { deletedAt?: string | null }
      | undefined;
    expect(removed).toBeTruthy();
    expect(typeof removed?.deletedAt).toBe("string");

    const expectedAfter = structuredClone(withCustomer);
    expectedAfter.customers = expectedAfter.customers.filter((entry) => entry.id !== customerId);
    expect(compareTenantRows(expectedAfter, after, tenantA)).toEqual([]);
  });

  it("serializa mutações concorrentes do mesmo tenant e não perde o espelho", async () => {
    const now = new Date().toISOString();
    const ids = [`cus_conc_1_${suffix}`, `cus_conc_2_${suffix}`];

    await Promise.all(
      ids.map((id, index) =>
        store.mutateDbForTenant(tenantA, (db) => {
          db.customers.push({
            id,
            tenantId: tenantA,
            type: "PF",
            name: `Cliente Concorrente ${id}`,
            phone: index === 0 ? "+5511955550001" : "+5511955550002",
            consent: { granted: false },
            createdAt: now,
            updatedAt: now,
            createdBy: userA,
          });
        }),
      ),
    );

    const snapshot = await store.readDbForTenant(tenantA);
    for (const id of ids) {
      expect(snapshot.customers.some((entry) => entry.id === id)).toBe(true);
    }
    const mirror = await clientModule.withTenant(tenantA, (client) =>
      writer.readTenantMirror(client, tenantA),
    );
    for (const id of ids) {
      expect(mirror!.customers.some((entry) => entry.id === id)).toBe(true);
    }
  });

  it("shadow aplica o diff dentro de SAVEPOINT e atualiza o espelho", async () => {    const before = await store.readDbForTenant(tenantA);
    const now = new Date().toISOString();
    const customerId = `cus_shadow_${suffix}`;
    const after: DatabaseShape = structuredClone(before);
    after.customers.push({
      id: customerId,
      tenantId: tenantA,
      type: "PF",
      name: "Cliente Shadow",
      phone: "+5511966660001",
      consent: { granted: false },
      createdAt: now,
      updatedAt: now,
      createdBy: userA,
    });

    const result = await clientModule.withTenant(tenantA, (client) =>
      writer.shadowApplyTenant(client, tenantA, before, after, now),
    );
    expect(result.skipped).toBe(false);
    expect(result.upserts).toBeGreaterThan(0);

    const snapshot = await store.readDbForTenant(tenantA);
    expect(snapshot.customers.some((entry) => entry.id === customerId)).toBe(true);
    const mirror = await clientModule.withTenant(tenantA, (client) =>
      writer.readTenantMirror(client, tenantA),
    );
    expect(mirror!.customers.some((entry) => entry.id === customerId)).toBe(true);
  });

  it("A/B: lavo_app não lê nem escreve linha de outro tenant", async () => {
    const snapshotA = await store.readDbForTenant(tenantA);
    const customerA = snapshotA.customers[0];
    if (!customerA) throw new Error("tenant A sem cliente para o teste A/B");
    const leak = await clientModule.withTenant(tenantB, async (client) => {
      const result = await client.query<{ count: string }>(
        "select count(*)::int as count from public.customers where tenant_id = $1",
        [tenantA],
      );
      return Number(result.rows[0]?.count ?? -1);
    });
    expect(leak).toBe(0);

    const update = await clientModule.withTenant(tenantB, (client) =>
      client.query("update public.customers set name = name where id = $1 and tenant_id = $2", [
        customerA.id,
        tenantA,
      ]),
    );
    expect(update.rowCount).toBe(0);

    await expect(
      clientModule.withTenant(tenantB, (client) =>
        client.query(
          `insert into public.customers
             (id, tenant_id, type, name, phone, consent_granted, created_by, created_at, updated_at)
           values ($1, $2, 'PF', 'Invasor', '', false, $3, now(), now())`,
          [`cus_inv_${suffix}`, tenantA, userB],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("diff é determinístico e não reescreve linha inalterada", () => {
    const db = activeTenantSlice(createSeedDatabase());
    const tenantId = db.tenants[0]!.id;
    const empty = diffTenant(db, db, tenantId, new Date().toISOString());
    expect(empty.counts).toEqual({ upserts: 0, removals: 0 });
    expect(stableStringify(empty)).toBe(
      stableStringify(diffTenant(db, db, tenantId, new Date().toISOString())),
    );
  });
});
