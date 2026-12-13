#!/usr/bin/env node
/**
 * Portão de importação no staging local (0002 já aplicada, schema public).
 *
 * Roteiro:
 *   1. TRUNCATE das 24 tabelas + lavo_state_tenant (staging local);
 *   2. importa fixture de 2 tenants e confere checksums;
 *   3. importa a fixture 2× e prova idempotência (contagens/checksums);
 *   4. prova A/B como lavo_app (A não vê B; insert cruzado negado);
 *   5. importa o backup real de 11 tenants e confere checksums;
 *   6. importa o backup real 2× e prova idempotência;
 *   7. lê o espelho, trunca o staging, restaura do espelho e confere
 *      contagens/checksums;
 *   8. resume contagens, hashes e resultado.
 *
 * Uso:
 *   $env:LAVO_STAGE_DATABASE_URL="postgresql://postgres@127.0.0.1:55432/lavo_staging"
 *   $env:LAVO_STAGE_SCHEMA="public"
 *   $env:LAVO_STAGE_SSL="disable"
 *   node scripts/import-staging-check.mjs
 *
 * Opcional: --file <backup.json> (padrão: o mais recente em .data/backups).
 * Não aplica DDL; não conecta em host remoto; nunca imprime URL/senha.
 */
import { createHash } from "node:crypto";
import pg from "pg";
import {
  TABLE_ORDER,
  buildDatabaseFromMirrors,
  importDatabase,
  latestBackupFile,
  loadDatabaseFile,
  resetStaging,
  resolveConnectionConfig,
  verifyDatabase,
} from "./import-jsonb.mjs";

const { Client } = pg;
const D = (value) => new Date(value).toISOString();

function buildFixture() {
  const createdAt = D("2026-01-01T12:00:00.000Z");
  const updatedAt = D("2026-01-02T12:00:00.000Z");
  const deletedAt = D("2026-01-03T12:00:00.000Z");
  const address = {
    cep: "01310-100",
    street: "Av. Paulista",
    number: "1000",
    complement: "sala 1",
    district: "Bela Vista",
    city: "São Paulo",
    state: "SP",
    latitude: -23.5614,
    longitude: -46.6559,
  };
  const makeTenant = (suffix) => ({
    id: `tnt_fixture_${suffix}`,
    name: `Fixture ${suffix.toUpperCase()}`,
    document: "",
    phone: "11999990000",
    email: `fixture-${suffix}@lavo.test`,
    plan: suffix === "a" ? "profissional" : "essencial",
    segments: suffix === "a" ? ["estofados", "climatizacao"] : ["estofados"],
    onboardingCompleted: true,
    createdAt,
  });
  const makeUser = (suffix) => ({
    id: `usr_fixture_${suffix}`,
    tenantId: `tnt_fixture_${suffix}`,
    name: `Owner ${suffix.toUpperCase()}`,
    email: `fixture-${suffix}@lavo.test`,
    role: "owner",
    phone: "11999990000",
    passwordHash: `fixture-hash-${suffix}`,
    active: true,
    sessionVersion: 0,
    createdAt,
  });
  const makeCustomer = (suffix, withAddress) => ({
    id: `cus_fixture_${suffix}`,
    tenantId: `tnt_fixture_${suffix}`,
    type: "PF",
    name: `Cliente ${suffix.toUpperCase()}`,
    document: suffix === "a" ? "11111111111" : "22222222222",
    phone: "11999990000",
    email: `cliente-${suffix}@lavo.test`,
    address: withAddress ? address : undefined,
    consent: { granted: suffix === "a", at: suffix === "a" ? createdAt : undefined, source: "fixture" },
    origin: "fixture",
    notes: "Fixture de importação",
    createdAt,
    updatedAt,
    createdBy: `usr_fixture_${suffix}`,
  });
  const makeSite = (suffix) => ({
    id: `site_fixture_${suffix}`,
    tenantId: `tnt_fixture_${suffix}`,
    customerId: `cus_fixture_${suffix}`,
    label: "Matriz",
    address,
    accessNotes: "Portaria lateral",
    isPrimary: true,
    createdAt,
    updatedAt,
  });
  const makeEquipment = (suffix) => ({
    id: `eqp_fixture_${suffix}`,
    tenantId: `tnt_fixture_${suffix}`,
    customerId: `cus_fixture_${suffix}`,
    siteId: `site_fixture_${suffix}`,
    type: "split_hi_wall",
    brand: "LG",
    model: "Dual Inverter",
    serial: `SERIAL-${suffix}`,
    btu: 12000,
    voltage: "220V",
    environment: "Sala",
    installedAt: createdAt,
    warrantyUntil: D("2027-01-01T12:00:00.000Z"),
    status: "ativo",
    notes: null,
    tag: suffix === "a" ? "EQ-FIX-A" : null,
    createdAt,
    updatedAt,
    createdBy: `usr_fixture_${suffix}`,
  });
  const makeCatalog = (suffix) => ({
    id: `svc_fixture_${suffix}`,
    tenantId: `tnt_fixture_${suffix}`,
    name: `Serviço ${suffix.toUpperCase()}`,
    line: suffix === "a" ? "climatizacao" : "estofados",
    category: suffix === "a" ? "higienizacao_ar" : "lavagem",
    basePriceCents: suffix === "a" ? 18000 : 5000,
    unit: "un",
    estimatedMinutes: 90,
    active: true,
    createdAt,
  });

  const travel = {
    originLabel: "Base",
    destinationLabel: "Cliente",
    distanceKm: 10,
    billableKm: 20,
    rateCentsPerKm: 200,
    totalCents: 4000,
    roundTrip: true,
  };

  return {
    version: 2,
    seededAt: D("2026-01-01T00:00:00.000Z"),
    tenants: [makeTenant("a"), makeTenant("b")],
    users: [makeUser("a"), makeUser("b")],
    customers: [
      makeCustomer("a", true),
      {
        ...makeCustomer("a", false),
        id: "cus_fixture_a_deleted",
        name: "Cliente removido",
        document: undefined,
        email: undefined,
        consent: { granted: false },
        deletedAt,
      },
      makeCustomer("b", false),
    ],
    sites: [
      makeSite("a"),
      {
        ...makeSite("a"),
        id: "site_fixture_a_deleted",
        label: "Endereço antigo",
        isPrimary: false,
        deletedAt,
      },
      makeSite("b"),
    ],
    equipment: [makeEquipment("a"), makeEquipment("b")],
    catalog: [makeCatalog("a"), makeCatalog("b")],
    maintenanceContracts: [
      {
        id: "ctr_fixture_a",
        tenantId: "tnt_fixture_a",
        customerId: "cus_fixture_a",
        siteId: "site_fixture_a",
        code: "CT-FIX-A",
        status: "ativa",
        frequency: "mensal",
        billingMode: "mensal",
        startDate: createdAt,
        endDate: D("2027-01-01T12:00:00.000Z"),
        monthlyValueCents: 25000,
        nextVisitAt: D("2026-02-01T12:00:00.000Z"),
        assigneeId: "usr_fixture_a",
        pmocEnabled: true,
        technicalResponsibleName: "Responsável A",
        notes: "Contrato fixture",
        createdAt,
        updatedAt,
        createdBy: "usr_fixture_a",
      },
    ],
    maintenanceContractEquipment: [
      {
        tenantId: "tnt_fixture_a",
        contractId: "ctr_fixture_a",
        equipmentId: "eqp_fixture_a",
        createdAt,
      },
    ],
    quotes: [
      {
        id: "qte_fixture_a",
        tenantId: "tnt_fixture_a",
        number: 1,
        customerId: "cus_fixture_a",
        line: "climatizacao",
        siteId: "site_fixture_a",
        status: "aprovado",
        items: [
          {
            id: "qti_fixture_a",
            description: "Higienização",
            serviceId: "svc_fixture_a",
            line: "climatizacao",
            category: "higienizacao_ar",
            equipmentId: "eqp_fixture_a",
            quantity: 1,
            unitPriceCents: 18000,
          },
        ],
        discountCents: 0,
        totalCents: 18000,
        validUntil: D("2026-02-01T12:00:00.000Z"),
        notes: "Orçamento fixture",
        travel,
        publicToken: "fixture-token-a",
        sentAt: createdAt,
        approvedAt: updatedAt,
        createdAt,
        updatedAt,
        createdBy: "usr_fixture_a",
      },
      {
        id: "qte_fixture_b",
        tenantId: "tnt_fixture_b",
        number: 1,
        customerId: "cus_fixture_b",
        items: [
          {
            id: "qti_fixture_b",
            description: "Lavagem",
            serviceId: "svc_fixture_b",
            category: "lavagem",
            quantity: 1,
            unitPriceCents: 5000,
          },
        ],
        discountCents: 0,
        totalCents: 5000,
        validUntil: D("2026-02-01T12:00:00.000Z"),
        publicToken: "fixture-token-b",
        createdAt,
        updatedAt,
        createdBy: "usr_fixture_b",
      },
    ],
    workOrders: [
      {
        id: "os_fixture_a",
        tenantId: "tnt_fixture_a",
        number: 1,
        customerId: "cus_fixture_a",
        quoteId: "qte_fixture_a",
        line: "climatizacao",
        siteId: "site_fixture_a",
        contractId: "ctr_fixture_a",
        status: "entregue",
        items: [
          {
            id: "woi_fixture_a",
            piece: "Split 12k",
            line: "climatizacao",
            services: ["higienizacao_ar"],
            equipmentId: "eqp_fixture_a",
            checklist: [{ key: "filtro", label: "Filtro", done: true }],
            measurements: { temperatura: "22" },
            stage: "entrega",
            priceCents: 18000,
            assigneeId: "usr_fixture_a",
            stageHistory: [
              { stage: "recebido", at: createdAt, by: "public" },
              { stage: "entrega", at: updatedAt, by: "usr_fixture_a" },
            ],
          },
        ],
        deadline: D("2026-02-01T12:00:00.000Z"),
        scheduledAt: createdAt,
        address,
        totalCents: 18000,
        travel,
        notes: "OS pública",
        internalNotes: "Nota interna",
        assigneeId: "usr_fixture_a",
        deliveredAt: updatedAt,
        createdAt,
        updatedAt,
        createdBy: "public",
      },
      {
        id: "os_fixture_b",
        tenantId: "tnt_fixture_b",
        number: 1,
        customerId: "cus_fixture_b",
        quoteId: "qte_fixture_b",
        status: "cancelada",
        items: [
          {
            id: "woi_fixture_b",
            piece: "Sofá",
            services: ["lavagem"],
            equipmentId: "eqp_fixture_b",
            stage: "recebido",
            priceCents: 5000,
            stageHistory: [{ stage: "recebido", at: createdAt, by: "usr_fixture_b" }],
          },
        ],
        deadline: D("2026-02-01T12:00:00.000Z"),
        totalCents: 5000,
        canceledAt: updatedAt,
        cancelReason: "Cliente desistiu",
        createdAt,
        updatedAt,
        createdBy: "usr_fixture_b",
      },
    ],
    subscriptions: [
      {
        id: "sub_fixture_a",
        tenantId: "tnt_fixture_a",
        plan: "profissional",
        status: "ativa",
        cycleStart: createdAt,
        cycleEnd: D("2026-02-01T12:00:00.000Z"),
        provider: "manual",
        invoices: [
          { id: "inv_fixture_a", amountCents: 0, status: "paga", dueDate: createdAt },
        ],
      },
      {
        id: "sub_fixture_b",
        tenantId: "tnt_fixture_b",
        plan: "essencial",
        status: "trial",
        cycleStart: createdAt,
        cycleEnd: D("2026-02-01T12:00:00.000Z"),
        provider: "manual",
        invoices: [
          { id: "inv_fixture_b", amountCents: 5000, status: "aberta", dueDate: createdAt },
        ],
      },
    ],
    photos: [
      {
        id: "pho_fixture_a",
        tenantId: "tnt_fixture_a",
        workOrderId: "os_fixture_a",
        kind: "antes",
        key: "seed/fixture-a.jpg",
        contentType: "image/jpeg",
        size: 100,
        createdAt,
        createdBy: "usr_fixture_a",
      },
      {
        id: "pho_fixture_b",
        tenantId: "tnt_fixture_b",
        workOrderId: "os_fixture_b",
        kind: "depois",
        key: "seed/fixture-b.jpg",
        contentType: "image/jpeg",
        size: 100,
        createdAt,
        createdBy: "usr_fixture_b",
      },
    ],
    payments: [
      {
        id: "pay_fixture_a",
        tenantId: "tnt_fixture_a",
        workOrderId: "os_fixture_a",
        amountCents: 18000,
        method: "pix",
        status: "pago",
        dueDate: createdAt,
        paidAt: updatedAt,
        createdAt,
      },
      {
        id: "pay_fixture_b",
        tenantId: "tnt_fixture_b",
        workOrderId: "os_fixture_b",
        amountCents: 5000,
        method: "boleto",
        status: "pendente",
        dueDate: D("2026-02-01T12:00:00.000Z"),
        createdAt,
      },
    ],
    appointments: [
      {
        id: "apt_fixture_a",
        tenantId: "tnt_fixture_a",
        workOrderId: "os_fixture_a",
        type: "servico",
        startsAt: createdAt,
        endsAt: D("2026-01-01T14:00:00.000Z"),
        assigneeId: "usr_fixture_a",
        contractId: "ctr_fixture_a",
        notes: "Agenda A",
        createdAt,
      },
      {
        id: "apt_fixture_b",
        tenantId: "tnt_fixture_b",
        workOrderId: "os_fixture_b",
        type: "coleta",
        startsAt: createdAt,
        endsAt: D("2026-01-01T13:00:00.000Z"),
        assigneeId: "usr_fixture_b",
        createdAt,
      },
    ],
    maintenanceVisits: [
      {
        id: "mvi_fixture_a",
        tenantId: "tnt_fixture_a",
        contractId: "ctr_fixture_a",
        periodKey: "2026-01",
        dueDate: D("2026-01-15T12:00:00.000Z"),
        status: "agendada",
        workOrderId: "os_fixture_a",
        appointmentId: "apt_fixture_a",
        createdAt,
      },
    ],
    contractInvoices: [
      {
        id: "cinv_fixture_a",
        tenantId: "tnt_fixture_a",
        contractId: "ctr_fixture_a",
        periodKey: "2026-01",
        amountCents: 25000,
        dueDate: D("2026-01-10T12:00:00.000Z"),
        status: "paga",
        paidAt: updatedAt,
        createdAt,
      },
    ],
    stockItems: [
      {
        id: "stk_fixture_a",
        tenantId: "tnt_fixture_a",
        name: "Insumo A",
        category: "insumo",
        unit: "L",
        balance: 10.5,
        minimum: 2,
        costCents: 1000,
        createdAt,
        updatedAt,
      },
      {
        id: "stk_fixture_b",
        tenantId: "tnt_fixture_b",
        name: "Insumo B",
        category: "peca",
        unit: "un",
        balance: 3,
        minimum: 1,
        costCents: 500,
        createdAt,
        updatedAt,
      },
    ],
    stockMovements: [
      {
        id: "mov_fixture_a",
        tenantId: "tnt_fixture_a",
        stockItemId: "stk_fixture_a",
        type: "entrada",
        quantity: 10.5,
        reason: "Compra",
        workOrderId: "os_fixture_a",
        createdAt,
        createdBy: "usr_fixture_a",
      },
      {
        id: "mov_fixture_b",
        tenantId: "tnt_fixture_b",
        stockItemId: "stk_fixture_b",
        type: "entrada",
        quantity: 3,
        reason: "Compra",
        createdAt,
        createdBy: "usr_fixture_b",
      },
    ],
    expenses: [
      {
        id: "exp_fixture_a",
        tenantId: "tnt_fixture_a",
        description: "Aluguel",
        category: "Estrutura",
        amountCents: 250000,
        dueDate: createdAt,
        paidAt: updatedAt,
        status: "pago",
      },
      {
        id: "exp_fixture_b",
        tenantId: "tnt_fixture_b",
        description: "Insumos",
        category: "Insumos",
        amountCents: 5000,
        dueDate: createdAt,
        status: "pendente",
      },
    ],
    auditLogs: [
      {
        id: "aud_fixture_a_user",
        tenantId: "tnt_fixture_a",
        actorId: "usr_fixture_a",
        action: "work_order.transition",
        entity: "WorkOrder",
        entityId: "os_fixture_a",
        before: { status: "pronta" },
        after: { status: "entregue" },
        createdAt: updatedAt,
      },
      {
        id: "aud_fixture_a_public",
        tenantId: "tnt_fixture_a",
        actorId: "public",
        action: "work_order.created",
        entity: "WorkOrder",
        entityId: "os_fixture_a",
        after: { source: "public" },
        createdAt,
      },
      {
        id: "aud_fixture_b_user",
        tenantId: "tnt_fixture_b",
        actorId: "usr_fixture_b",
        action: "work_order.canceled",
        entity: "WorkOrder",
        entityId: "os_fixture_b",
        createdAt: updatedAt,
      },
    ],
  };
}

const results = [];
let failures = 0;

function record(ok, name, detail = "") {
  results.push({ ok, name, detail });
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function must(condition, message) {
  if (!condition) throw new Error(message);
}

async function tableCounts(client, schema) {
  const tables = [...TABLE_ORDER, "lavo_state_tenant"];
  const out = {};
  for (const table of tables) {
    const { rows } = await client.query(`select count(*)::int as n from "${schema}"."${table}"`);
    out[table] = rows[0].n;
  }
  return out;
}

function compareCounts(left, right) {
  const diffs = [];
  for (const table of Object.keys(left)) {
    if (left[table] !== right[table]) diffs.push(`${table}: ${left[table]} -> ${right[table]}`);
  }
  return diffs;
}

function totalRows(counts) {
  return Object.entries(counts)
    .filter(([table]) => table !== "lavo_state_tenant")
    .reduce((sum, [, value]) => sum + value, 0);
}

function aggregates(verifyResults) {
  const map = Object.fromEntries(verifyResults.map((result) => [result.tenantId, result.sourceHash]));
  const aggregate = createHash("sha256")
    .update(
      Object.entries(map)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([tenant, hash]) => `${tenant}:${hash}`)
        .join("\n"),
    )
    .digest("hex");
  return { map, aggregate };
}

async function verifyAndRecord(client, schema, database, tenantIds, label) {
  const verifyResults = await verifyDatabase({ client, schema, database, tenantIds });
  let ok = true;
  for (const result of verifyResults) {
    if (!result.ok) {
      ok = false;
      console.log(`  DIFERENÇA ${result.tenantId}: origem=${result.sourceHash} banco=${result.dbHash}`);
      for (const diff of result.diffs) console.log(`    - ${diff}`);
    }
  }
  const { aggregate } = aggregates(verifyResults);
  record(ok, `checksum ${label}`, `${verifyResults.length}/${verifyResults.length} tenants · agregado=${aggregate}`);
  return verifyResults;
}

async function idempotency(client, schema, database, tenantIds, importOptions, label) {
  const beforeCounts = await tableCounts(client, schema);
  const beforeVerify = await verifyAndRecord(client, schema, database, tenantIds, `${label} (1ª)`);
  const beforeHashes = aggregates(beforeVerify).map;

  await importDatabase({
    client,
    schema,
    database,
    tenantIds,
    sourceSha256: importOptions.sourceSha256,
    mirror: true,
    notes: `staging-check ${label} 2x`,
  });

  const afterCounts = await tableCounts(client, schema);
  const afterVerify = await verifyAndRecord(client, schema, database, tenantIds, `${label} (2ª)`);
  const afterHashes = aggregates(afterVerify).map;

  const countDiffs = compareCounts(beforeCounts, afterCounts);
  record(countDiffs.length === 0, `idempotência de contagens ${label}`, countDiffs.join(", ") || "sem diferença");
  const hashDiffs = Object.keys(beforeHashes).filter((tenant) => beforeHashes[tenant] !== afterHashes[tenant]);
  record(hashDiffs.length === 0, `idempotência de checksums ${label}`, hashDiffs.join(", ") || "sem diferença");
  return { beforeCounts, afterCounts, beforeVerify, afterVerify, beforeHashes, afterHashes };
}

async function abTest(client, schema) {
  const startIndex = results.length;
  const tenantA = "tnt_fixture_a";
  const tenantB = "tnt_fixture_b";
  let thrown = null;
  await client.query("begin");
  try {
    await client.query(`set local search_path to "${schema}"`);
    await client.query("set local role lavo_app");

    const noGuc = await client.query("select count(*)::int as n from customers");
    record(noGuc.rows[0].n === 0, "A/B sem GUC devolve 0", String(noGuc.rows[0].n));

    await client.query("select set_config('app.tenant_id', $1, true)", [tenantA]);
    const a = await client.query(
      `select count(*)::int as n,
              count(distinct tenant_id)::int as tenants,
              count(*) filter (where tenant_id <> $1)::int as other
         from customers`,
      [tenantA],
    );
    record(
      a.rows[0].n > 0 && a.rows[0].tenants === 1 && a.rows[0].other === 0,
      "A vê só A (customers)",
      JSON.stringify(a.rows[0]),
    );
    const bVisibleForA = await client.query("select count(*)::int as n from customers where tenant_id = $1", [tenantB]);
    record(bVisibleForA.rows[0].n === 0, "A não vê B", String(bVisibleForA.rows[0].n));

    const mirrorA = await client.query("select count(*)::int as n from lavo_state_tenant");
    record(mirrorA.rows[0].n === 1, "A vê só o espelho A", String(mirrorA.rows[0].n));

    await client.query("savepoint ab_cross");
    let crossCode = null;
    try {
      await client.query(
        `insert into customers (id, tenant_id, name, phone, created_by)
         values ('cus_fixture_evil', $1, 'Evil', '11999990000', $2)`,
        [tenantB, "usr_fixture_b"],
      );
    } catch (error) {
      crossCode = error.code;
    } finally {
      await client.query("rollback to savepoint ab_cross");
    }
    record(crossCode === "42501", "insert cruzado negado", crossCode ?? "passou");

    const updateB = await client.query("update customers set name = 'hack' where id = 'cus_fixture_b'");
    record(updateB.rowCount === 0, "A não atualiza B", `rowCount=${updateB.rowCount}`);

    await client.query("select set_config('app.tenant_id', $1, true)", [tenantB]);
    const mirrorB = await client.query("select count(*)::int as n from lavo_state_tenant");
    record(mirrorB.rows[0].n === 1, "B vê só o espelho B", String(mirrorB.rows[0].n));
  } catch (error) {
    thrown = error;
    console.log(`  ERRO A/B: ${error.message}`);
  } finally {
    await client.query("rollback").catch(() => {});
  }
  const ok = !thrown && results.slice(startIndex).every((result) => result.ok);
  record(ok, "A/B concluído", thrown ? thrown.message : "");
}

async function main() {
  const fileIndex = process.argv.indexOf("--file");
  const realFile = fileIndex >= 0 ? process.argv[fileIndex + 1] : latestBackupFile();
  must(realFile, "--file exige caminho");

  const config = resolveConnectionConfig({ allowReset: true });
  must(
    config.schema === "public" || config.schema.startsWith("lavo_"),
    `schema ${config.schema} recusado para reset`,
  );
  must(
    /staging|test|local|dev/i.test(config.databaseName),
    `banco ${config.databaseName} recusado para reset`,
  );
  const client = new Client({ connectionString: config.url, ssl: config.ssl });
  await client.connect();

  try {
    console.log(
      `Banco: ${config.host}${config.port ? `:${config.port}` : ""}/${config.databaseName} · schema ${config.schema}`,
    );

    const fixture = buildFixture();
    const fixtureTenantIds = fixture.tenants.map((tenant) => tenant.id);
    const real = loadDatabaseFile(realFile);
    const realTenantIds = real.database.tenants.map((tenant) => tenant.id);
    const allTenantIds = [...fixtureTenantIds, ...realTenantIds];

    console.log(`Fixture: ${fixtureTenantIds.length} tenants · Backup real: ${pathRelative(real.file)} (${realTenantIds.length} tenants)`);

    // 1. reset local
    await resetStaging({ client, schema: config.schema });
    const empty = await tableCounts(client, config.schema);
    record(
      Object.values(empty).every((count) => count === 0),
      "reset inicial deixou 24 tabelas + espelho vazios",
    );

    // 2. fixture + checksum
    await importDatabase({
      client,
      schema: config.schema,
      database: fixture,
      tenantIds: fixtureTenantIds,
      mirror: true,
      sourceSha256: createHash("sha256").update(JSON.stringify(fixture)).digest("hex"),
      notes: "staging-check fixture",
    });
    await verifyAndRecord(client, config.schema, fixture, fixtureTenantIds, "fixture");

    // 3. fixture 2× idempotente
    await idempotency(client, config.schema, fixture, fixtureTenantIds, {}, "fixture");

    // 4. A/B como lavo_app
    await abTest(client, config.schema);

    // 5. backup real + checksum
    await importDatabase({
      client,
      schema: config.schema,
      database: real.database,
      tenantIds: realTenantIds,
      mirror: true,
      sourceSha256: real.sourceSha256,
      notes: "staging-check real",
    });
    const realVerify = await verifyAndRecord(client, config.schema, real.database, realTenantIds, "backup real");
    const realAggregates = aggregates(realVerify);
    const realOnlyCounts = realVerify.reduce((total, result) => {
      for (const [table, count] of Object.entries(result.counts)) {
        total[table] = (total[table] ?? 0) + count;
      }
      return total;
    }, {});
    record(true, "contagens do backup real", `${totalRows(realOnlyCounts)} linhas em 24 tabelas`);

    // 6. real 2× idempotente
    await idempotency(client, config.schema, real.database, realTenantIds, { sourceSha256: real.sourceSha256 }, "backup real");

    // 7. espelho + rollback destrutivo
    const mirrorRows = await client.query(
      `select tenant_id, data from "${config.schema}".lavo_state_tenant order by tenant_id`,
    );
    record(mirrorRows.rowCount === allTenantIds.length, "espelho tem um registro por tenant", String(mirrorRows.rowCount));
    const mirrorDb = buildDatabaseFromMirrors(mirrorRows.rows);
    const mirrorVerify = await verifyAndRecord(client, config.schema, mirrorDb, allTenantIds, "espelho");
    const beforeCounts = await tableCounts(client, config.schema);
    const beforeAggregate = aggregates(mirrorVerify).aggregate;

    await resetStaging({ client, schema: config.schema });
    const afterReset = await tableCounts(client, config.schema);
    record(
      Object.values(afterReset).every((count) => count === 0),
      "rollback: staging truncado",
    );

    await importDatabase({
      client,
      schema: config.schema,
      database: mirrorDb,
      tenantIds: allTenantIds,
      mirror: true,
      sourceSha256: createHash("sha256").update(JSON.stringify(mirrorDb)).digest("hex"),
      notes: "staging-check rollback from mirror",
    });
    const restoredCounts = await tableCounts(client, config.schema);
    const restoredVerify = await verifyAndRecord(client, config.schema, mirrorDb, allTenantIds, "rollback");
    const afterAggregate = aggregates(restoredVerify).aggregate;

    const rollbackCountDiffs = compareCounts(beforeCounts, restoredCounts);
    record(rollbackCountDiffs.length === 0, "rollback: contagens iguais", rollbackCountDiffs.join(", ") || "sem diferença");
    record(
      beforeAggregate === afterAggregate,
      "rollback: checksum agregado igual",
      `${beforeAggregate} -> ${afterAggregate}`,
    );

    // 8. resumo
    console.log("\nResumo:");
    console.log(`  banco final: ${totalRows(await tableCounts(client, config.schema))} linhas (fixture + real, inclui soft delete)`);
    console.log(`  backup real: ${totalRows(realOnlyCounts)} linhas`);
    console.log(`  checksums reais (${realTenantIds.length}):`);
    for (const [tenant, hash] of Object.entries(realAggregates.map)) console.log(`    ${tenant} ${hash}`);
    console.log(`  agregado real: ${realAggregates.aggregate}`);
    console.log(`  espelho/rollback agregado: ${beforeAggregate}`);
    console.log(`  A/B: ${results.find((result) => result.name === "A/B concluído")?.ok ? "PASS" : "FAIL"}`);
    console.log(`  rollback: ${rollbackCountDiffs.length === 0 && beforeAggregate === afterAggregate ? "PASS" : "FAIL"}`);
  } finally {
    await client.end().catch(() => {});
  }
}

function pathRelative(file) {
  const relative = file.startsWith(process.cwd()) ? file.slice(process.cwd().length + 1) : file;
  return relative.replaceAll("\\", "/");
}

main()
  .then(() => {
    console.log(`\n${failures === 0 ? "APROVADO" : "REPROVADO"} — ${results.length - failures}/${results.length} checagens.`);
    if (failures > 0) process.exitCode = 1;
  })
  .catch((error) => {
    console.error(`ERRO: ${error.message}`);
    process.exit(1);
  });
