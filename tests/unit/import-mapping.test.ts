// @vitest-environment node
// @ts-expect-error — script .mjs sem declaração de tipos; os testes exercitam o contrato em runtime.
import * as importer from "../../scripts/import-jsonb.mjs";
import { describe, expect, it } from "vitest";

const {
  buildDatabaseFromMirrors,
  buildMirrorSlice,
  buildRows,
  buildTenantView,
  canonicalize,
  diffViews,
  hashTenantView,
  mapAuditLogRow,
  mapCustomer,
  mapPhotoRow,
  mapQuoteItemRow,
  mapQuoteRow,
  mapStageHistoryRow,
  mapStockItemRow,
  mapSubscriptionInvoiceRow,
  mapSubscriptionRow,
  mapTenant,
  mapUser,
  mapWorkOrderItemRow,
  mapWorkOrderRow,
  validateDatabase,
} = importer;

const D = (value: string) => new Date(value).toISOString();
const CREATED = "2026-01-01T12:00:00.000Z";
const UPDATED = "2026-01-02T12:00:00.000Z";
const DELETED = "2026-01-03T12:00:00.000Z";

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

const travel = {
  originLabel: "Base",
  destinationLabel: "Cliente",
  distanceKm: 10,
  billableKm: 20,
  rateCentsPerKm: 200,
  totalCents: 4000,
  roundTrip: true,
};

function fixture() {
  return {
    version: 2,
    seededAt: D(CREATED),
    tenants: [
      {
        id: "tnt_a",
        name: "Tenant A",
        document: "",
        phone: "11999990000",
        email: "a@lavo.test",
        plan: "profissional",
        segments: ["estofados", "climatizacao"],
        onboardingCompleted: true,
        createdAt: CREATED,
      },
      {
        id: "tnt_b",
        name: "Tenant B",
        document: "",
        phone: "11999990000",
        email: "b@lavo.test",
        plan: "essencial",
        createdAt: CREATED,
      },
    ],
    users: [
      {
        id: "usr_a",
        tenantId: "tnt_a",
        name: "Owner A",
        email: "a@lavo.test",
        role: "owner",
        phone: "11999990000",
        passwordHash: "hash-a",
        active: true,
        sessionVersion: 3,
        createdAt: CREATED,
      },
      {
        id: "usr_b",
        tenantId: "tnt_b",
        name: "Owner B",
        email: "b@lavo.test",
        role: "technician",
        passwordHash: "hash-b",
        active: false,
        createdAt: CREATED,
      },
    ],
    customers: [
      {
        id: "cus_a",
        tenantId: "tnt_a",
        type: "PF",
        name: "Cliente A",
        document: "11111111111",
        phone: "11999990000",
        email: "cliente-a@lavo.test",
        address,
        consent: { granted: true, at: CREATED, source: "site" },
        origin: "indicação",
        notes: "Nota A",
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "usr_a",
      },
      {
        id: "cus_a_deleted",
        tenantId: "tnt_a",
        type: "PF",
        name: "Cliente removido",
        phone: "11999990000",
        consent: { granted: false },
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "usr_a",
        deletedAt: DELETED,
      },
      {
        id: "cus_b",
        tenantId: "tnt_b",
        type: "PJ",
        name: "Cliente B",
        document: "22222222222",
        phone: "11999990000",
        consent: { granted: false },
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "usr_b",
      },
    ],
    sites: [
      {
        id: "site_a",
        tenantId: "tnt_a",
        customerId: "cus_a",
        label: "Matriz",
        address,
        accessNotes: "Portaria",
        isPrimary: true,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
      {
        id: "site_a_deleted",
        tenantId: "tnt_a",
        customerId: "cus_a",
        label: "Antigo",
        address,
        isPrimary: false,
        createdAt: CREATED,
        updatedAt: UPDATED,
        deletedAt: DELETED,
      },
      {
        id: "site_b",
        tenantId: "tnt_b",
        customerId: "cus_b",
        label: "Matriz",
        address,
        isPrimary: true,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ],
    equipment: [
      {
        id: "eqp_a",
        tenantId: "tnt_a",
        customerId: "cus_a",
        siteId: "site_a",
        type: "split_hi_wall",
        brand: "LG",
        model: "Dual",
        serial: "SER-A",
        btu: 12000,
        voltage: "220V",
        environment: "Sala",
        installedAt: CREATED,
        warrantyUntil: D("2027-01-01T12:00:00.000Z"),
        status: "ativo",
        tag: "EQ-A",
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "usr_a",
      },
    ],
    catalog: [
      {
        id: "svc_a",
        tenantId: "tnt_a",
        name: "Higienização",
        line: "climatizacao",
        category: "higienizacao_ar",
        basePriceCents: 18000,
        unit: "un",
        estimatedMinutes: 90,
        active: true,
        createdAt: CREATED,
      },
    ],
    maintenanceContracts: [],
    maintenanceContractEquipment: [],
    maintenanceVisits: [],
    contractInvoices: [],
    quotes: [
      {
        id: "qte_a",
        tenantId: "tnt_a",
        number: 1,
        customerId: "cus_a",
        line: "climatizacao",
        siteId: "site_a",
        status: "aprovado",
        items: [
          {
            id: "qti_a_1",
            description: "Higienização",
            serviceId: "svc_a",
            line: "climatizacao",
            category: "higienizacao_ar",
            equipmentId: "eqp_a",
            quantity: 1,
            unitPriceCents: 18000,
          },
          {
            id: "qti_a_2",
            description: "Impermeabilização",
            category: "impermeabilizacao",
            quantity: 1,
            unitPriceCents: 18000,
          },
        ],
        discountCents: 0,
        totalCents: 36000,
        validUntil: D("2026-02-01T12:00:00.000Z"),
        notes: "Nota",
        travel,
        publicToken: "token-a",
        sentAt: CREATED,
        approvedAt: UPDATED,
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "usr_a",
      },
    ],
    workOrders: [
      {
        id: "os_a",
        tenantId: "tnt_a",
        number: 1,
        customerId: "cus_a",
        quoteId: "qte_a",
        line: "climatizacao",
        siteId: "site_a",
        status: "entregue",
        items: [
          {
            id: "woi_a",
            piece: "Split",
            line: "climatizacao",
            services: ["lavagem", "impermeabilizacao"],
            equipmentId: "eqp_a",
            checklist: [
              { key: "filtro", label: "Filtro", done: true },
              { key: "gás", label: "Gás", done: false },
            ],
            measurements: { temperatura: "22", pressao: "80" },
            stage: "entrega",
            priceCents: 36000,
            assigneeId: "usr_a",
            stageHistory: [
              { stage: "recebido", at: CREATED, by: "public" },
              { stage: "entrega", at: UPDATED, by: "usr_a" },
            ],
          },
        ],
        deadline: D("2026-02-01T12:00:00.000Z"),
        scheduledAt: CREATED,
        address,
        totalCents: 36000,
        travel,
        notes: "OS",
        internalNotes: "Interna",
        assigneeId: "usr_a",
        deliveredAt: UPDATED,
        createdAt: CREATED,
        updatedAt: UPDATED,
        createdBy: "public",
      },
    ],
    photos: [
      {
        id: "pho_a",
        tenantId: "tnt_a",
        workOrderId: "os_a",
        kind: "antes",
        key: "seed/a.jpg",
        contentType: "image/jpeg",
        size: 10,
        createdAt: CREATED,
        createdBy: "usr_a",
      },
    ],
    payments: [],
    appointments: [],
    stockItems: [
      {
        id: "stk_a",
        tenantId: "tnt_a",
        name: "Insumo",
        category: "insumo",
        unit: "L",
        balance: 10.5,
        minimum: 2,
        costCents: 1000,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ],
    stockMovements: [],
    expenses: [],
    subscriptions: [
      {
        id: "sub_a",
        tenantId: "tnt_a",
        plan: "profissional",
        status: "ativa",
        cycleStart: CREATED,
        cycleEnd: D("2026-02-01T12:00:00.000Z"),
        provider: "manual",
        invoices: [
          { id: "inv_a", amountCents: 0, status: "paga", dueDate: CREATED },
        ],
      },
    ],
    auditLogs: [
      {
        id: "aud_a",
        tenantId: "tnt_a",
        actorId: "public",
        action: "work_order.created",
        entity: "WorkOrder",
        entityId: "os_a",
        after: { source: "public" },
        createdAt: CREATED,
      },
      {
        id: "aud_a_user",
        tenantId: "tnt_a",
        actorId: "usr_a",
        action: "work_order.transition",
        entity: "WorkOrder",
        entityId: "os_a",
        before: { status: "pronta" },
        after: { status: "entregue" },
        createdAt: UPDATED,
      },
    ],
  };
}

describe("mapeamento jsonb → colunas", () => {
  it("mapeia endereço, consentimento, enums e datas do cliente", () => {
    const database = fixture();
    const row = mapCustomer(database.customers[0]);

    expect(row).toMatchObject({
      id: "cus_a",
      tenant_id: "tnt_a",
      type: "PF",
      name: "Cliente A",
      document: "11111111111",
      phone: "11999990000",
      consent_granted: true,
      consent_at: CREATED,
      consent_source: "site",
      origin: "indicação",
      address_cep: "01310-100",
      address_state: "SP",
      address_latitude: -23.5614,
      created_by: "usr_a",
    });
    expect(row.deleted_at).toBeNull();
  });

  it("zera endereço ausente e exige consent_at quando granted", () => {
    const database = fixture();
    const row = mapCustomer(database.customers[2]);
    expect(row.address_cep).toBeNull();
    expect(row.address_state).toBeNull();
    expect(row.consent_granted).toBe(false);

    expect(() =>
      mapCustomer({
        ...database.customers[0],
        consent: { granted: true },
      }),
    ).toThrow(/consent\.at/);
  });

  it("mapeia work order público (created_by NULL + created_via public)", () => {
    const database = fixture();
    const row = mapWorkOrderRow(database.workOrders[0]);
    expect(row.created_by).toBeNull();
    expect(row.created_via).toBe("public");
    expect(row.address_cep).toBe("01310-100");
    expect(row.travel_total_cents).toBe(4000);
    expect(row.delivered_at).toBe(UPDATED);

    const system = mapWorkOrderRow({
      ...database.workOrders[0],
      createdBy: undefined,
      createdVia: "system",
    });
    expect(system.created_by).toBeNull();
    expect(system.created_via).toBe("system");
  });

  it("rejeita status entregue sem deliveredAt e cancelada sem motivo", () => {
    const database = fixture();
    const order = database.workOrders[0]!;
    expect(() => mapWorkOrderRow({ ...order, deliveredAt: undefined })).toThrow(/deliveredAt/);
    expect(() =>
      mapWorkOrderRow({
        ...order,
        status: "cancelada",
        deliveredAt: undefined,
        canceledAt: UPDATED,
        cancelReason: "abc",
      }),
    ).toThrow(/cancelReason/);
  });

  it("mapeia checklist/measurements JSONB, services e posição", () => {
    const database = fixture();
    const order = database.workOrders[0]!;
    const row = mapWorkOrderItemRow(order.items[0]!, order, 0);
    expect(row.checklist).toEqual(order.items[0]!.checklist);
    expect(row.measurements).toEqual(order.items[0]!.measurements);
    expect(row.services).toEqual(["lavagem", "impermeabilizacao"]);
    expect(row.position).toBe(0);

    expect(() =>
      mapWorkOrderItemRow({ ...order.items[0]!, checklist: { key: "x" } }, order, 0),
    ).toThrow(/checklist/);
    expect(() =>
      mapWorkOrderItemRow({ ...order.items[0]!, measurements: [] }, order, 0),
    ).toThrow(/measurements/);
  });

  it("mapeia foto seed, checksum nulo e exige exatamente um pai", () => {
    const database = fixture();
    const row = mapPhotoRow(database.photos[0]);
    expect(row.storage_provider).toBe("seed");
    expect(row.checksum).toBeNull();
    expect(row.work_order_id).toBe("os_a");

    expect(() => mapPhotoRow({ ...database.photos[0], quoteId: "qte_a" })).toThrow(/um pai/);
    expect(() => mapPhotoRow({ ...database.photos[0], checksum: "abc" })).toThrow(/checksum/);
  });

  it("mapeia ator public/sistema/usuário na auditoria", () => {
    const database = fixture();
    const publicRow = mapAuditLogRow(database.auditLogs[0]);
    expect(publicRow.actor_type).toBe("public");
    expect(publicRow.actor_id).toBeNull();

    const userRow = mapAuditLogRow(database.auditLogs[1]);
    expect(userRow.actor_type).toBe("user");
    expect(userRow.actor_id).toBe("usr_a");

    const systemRow = mapAuditLogRow({ ...database.auditLogs[0], actorId: null });
    expect(systemRow.actor_type).toBe("system");
    expect(systemRow.actor_id).toBeNull();
  });

  it("gera id determinístico de stage history e normaliza by public", () => {
    const database = fixture();
    const order = database.workOrders[0]!;
    const item = order.items[0]!;
    const first = mapStageHistoryRow(item, item.stageHistory[0], 0, "tnt_a");
    const again = mapStageHistoryRow(item, item.stageHistory[0], 0, "tnt_a");
    const differentPosition = mapStageHistoryRow(item, item.stageHistory[0], 1, "tnt_a");

    expect(first.id).toBe(again.id);
    expect(first.id).not.toBe(differentPosition.id);
    expect(first.actor_id).toBeNull();
    expect(first.created_at).toBe(CREATED);
  });

  it("exige travel tudo-ou-nada e mapeia itens do orçamento", () => {
    const database = fixture();
    const quote = database.quotes[0]!;
    const row = mapQuoteRow(quote);
    expect(row.travel_total_cents).toBe(4000);
    expect(row.items).toBeUndefined();
    expect(() => mapQuoteRow({ ...quote, travel: { totalCents: 1 } })).toThrow(/travel/);

    const item = mapQuoteItemRow(quote.items[1]!, quote, 1);
    expect(item.position).toBe(1);
    expect(item.service_id).toBeNull();
    expect(item.line).toBeNull();
  });

  it("mapeia estoque decimal, subscription e invoice sem createdAt", () => {
    const database = fixture();
    const stock = mapStockItemRow(database.stockItems[0]);
    expect(stock.balance).toBe(10.5);
    expect(stock.category).toBe("insumo");
    expect(() => mapStockItemRow({ ...database.stockItems[0], category: "quimico" })).toThrow(/category/);

    const subscription = mapSubscriptionRow(database.subscriptions[0]);
    expect(subscription.cycle_end).toMatch(/Z$/);
    expect(subscription.created_at).toBeUndefined();

    const invoice = mapSubscriptionInvoiceRow(database.subscriptions[0]!.invoices[0]!, database.subscriptions[0]!);
    expect(invoice.amount_cents).toBe(0);
    expect(invoice.status).toBe("paga");
  });

  it("rejeita enums fora do domínio antes do banco", () => {
    const database = fixture();
    expect(() => mapUser({ ...database.users[0], role: "root" })).toThrow(/role/);
    expect(() => mapCustomer({ ...database.customers[0], type: "XX" })).toThrow(/type/);
    expect(() => mapWorkOrderRow({ ...database.workOrders[0], status: "invalido" })).toThrow(/status/);
    expect(() => mapPhotoRow({ ...database.photos[0], kind: "outro" })).toThrow(/kind/);
  });

  it("aplica defaults do domínio (tenant, usuário)", () => {
    const database = fixture();
    const tenant = mapTenant({
      id: "tnt_x",
      name: "X",
      phone: "",
      email: "",
      createdAt: CREATED,
    });
    expect(tenant.document).toBe("");
    expect(tenant.plan).toBe("essencial");
    expect(tenant.segments).toEqual(["estofados"]);
    expect(tenant.onboarding_completed).toBe(true);

    const user = mapUser({
      id: "usr_x",
      tenantId: "tnt_x",
      name: "X",
      email: "X@LAVO.TEST",
      passwordHash: "h",
      createdAt: CREATED,
    });
    expect(user.email).toBe("x@lavo.test");
    expect(user.role).toBe("attendant");
    expect(user.active).toBe(true);
    expect(user.session_version).toBe(0);
    expect(user.phone).toBeNull();
  });
});

describe("checksum canônico e divergência", () => {
  it("filtra soft delete na view e mantém a linha nas rows de import", () => {
    const database = fixture();
    const rows = buildRows(database, "tnt_a");
    expect(rows.customers.map((row: { id: string }) => row.id)).toContain("cus_a_deleted");
    expect(rows.sites.map((row: { id: string }) => row.id)).toContain("site_a_deleted");

    const view = buildTenantView(database, "tnt_a");
    expect(view.customers.map((row: { id: string }) => row.id)).toEqual(["cus_a"]);
    expect(view.sites.map((row: { id: string }) => row.id)).toEqual(["site_a"]);
    expect((view.workOrders[0] as { createdBy: string }).createdBy).toBe("public");
    expect((view.workOrders[0] as { createdVia: string }).createdVia).toBe("public");
    expect(
      (view.workOrders[0] as { items: Array<{ stageHistory: Array<{ by: string }> }> }).items[0]!
        .stageHistory[0]!.by,
    ).toBe("public");
    expect((view.auditLogs[0] as { actorType: string }).actorType).toBe("public");
    expect((view.photos[0] as { storageProvider: string }).storageProvider).toBe("seed");
  });

  it("ordena coleções/itens/histórico sem depender da ordem do JSON", () => {
    const database = fixture();
    const base = hashTenantView(buildTenantView(database, "tnt_a"));

    const shuffled = structuredClone(database);
    shuffled.customers.reverse();
    shuffled.users.reverse();
    shuffled.auditLogs.reverse();
    shuffled.quotes[0]!.items.reverse();
    shuffled.workOrders[0]!.items[0]!.stageHistory.reverse();
    shuffled.subscriptions[0]!.invoices.reverse();

    expect(hashTenantView(buildTenantView(shuffled, "tnt_a"))).toBe(base);
  });

  it("preserva ordem de services e checklist (não são sets)", () => {
    const database = fixture();
    const base = hashTenantView(buildTenantView(database, "tnt_a"));

    const services = structuredClone(database);
    services.workOrders[0]!.items[0]!.services.reverse();
    expect(hashTenantView(buildTenantView(services, "tnt_a"))).not.toBe(base);

    const checklist = structuredClone(database);
    checklist.workOrders[0]!.items[0]!.checklist.reverse();
    expect(hashTenantView(buildTenantView(checklist, "tnt_a"))).not.toBe(base);
  });

  it("normaliza null/undefined e detecta divergência com caminho", () => {
    expect(hashTenantView({ customers: [{ id: "x", notes: null }] })).toBe(
      hashTenantView({ customers: [{ id: "x", notes: undefined }] }),
    );

    const database = fixture();
    const source = buildTenantView(database, "tnt_a");
    const changed = structuredClone(database);
    changed.customers[0]!.name = "Nome alterado";
    const diffs = diffViews(source, buildTenantView(changed, "tnt_a"));
    expect(diffs.length).toBeGreaterThan(0);
    expect(diffs.some((diff: string) => diff.includes("customers"))).toBe(true);
  });

  it("não inclui version/seededAt no snapshot por tenant", () => {
    const database = fixture();
    const view = buildTenantView(database, "tnt_a");
    expect(view).not.toHaveProperty("version");
    expect(view).not.toHaveProperty("seededAt");
    expect(view).toHaveProperty("tenants");
    expect(view.tenants).toHaveLength(1);
  });

  it("canonicaliza -0 e chaves de objeto", () => {
    expect(canonicalize({ b: 1, a: -0 })).toEqual({ a: 0, b: 1 });
  });
});

describe("espelho e validação", () => {
  it("monta o DatabaseShape a partir dos espelhos por tenant", () => {
    const database = fixture();
    const merged = buildDatabaseFromMirrors([
      { tenant_id: "tnt_a", data: buildMirrorSlice(database, "tnt_a") },
      { tenant_id: "tnt_b", data: buildMirrorSlice(database, "tnt_b") },
    ]);
    expect(merged.tenants.map((tenant: { id: string }) => tenant.id).sort()).toEqual(["tnt_a", "tnt_b"]);
    expect(merged.users).toHaveLength(2);
    expect(merged.customers).toHaveLength(3);
    expect(merged.version).toBe(2);
    expect(merged.tenants.every((tenant: { id: string }) => tenant.id !== "tnt_c")).toBe(true);
  });

  it("valida versão, tenant órfão, id duplicado e chaves únicas", () => {
    const database = fixture();
    expect(() => validateDatabase(database)).not.toThrow();
    expect(() => validateDatabase({ ...database, version: 1 })).toThrow(/versão/);

    const orphan = structuredClone(database);
    orphan.users[0]!.tenantId = "tnt_missing";
    expect(() => validateDatabase(orphan)).toThrow(/tenant inexistente/);

    const duplicate = structuredClone(database);
    duplicate.customers[1]!.id = "cus_a";
    expect(() => validateDatabase(duplicate)).toThrow(/duplicado/);

    const duplicateEmail = structuredClone(database);
    duplicateEmail.users[1]!.email = "A@LAVO.TEST";
    expect(() => validateDatabase(duplicateEmail)).toThrow(/email/);
  });
});
