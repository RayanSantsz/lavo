// @vitest-environment node
/**
 * Escopo de leitura do técnico (`orders:read:own`): no mesmo tenant, só enxerga
 * OS atribuídas a ele, clientes/orçamentos/fotos ligados a essas OS e um painel
 * sem OS nem números de outros responsáveis.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  __resetCacheForTests,
  mutateDbForTenant,
  readDb,
  resetDb,
} from "@/server/db/store";
import {
  getCustomerDetail,
  getDashboard,
  getQuoteDetail,
  getWorkOrderDetail,
  listCustomers,
  listDeliveries,
  listQuotes,
  listWorkOrders,
} from "@/server/data/queries";
import { orderReadScope } from "@/domain/permissions";
import { canReadPhotoInDb } from "@/server/auth/scope";
import type { DatabaseShape } from "@/domain/entities";

const TENANT = "tnt_nimbus";
const RAFAEL = "usr_rafael";
const OUTRA_OS = "os_2104"; // atribuída à atendente, não ao Rafael
const PROPRIA_OS = "os_2101"; // atribuída ao Rafael

let db: DatabaseShape;

beforeAll(async () => {
  __resetCacheForTests();
  await resetDb();
  const seed = await readDb();
  // No seed, o cliente da os_2104 também tem uma OS de climatização do Rafael.
  // Passa todas as OS desse cliente para a atendente para provar o recorte de
  // cliente: o técnico não pode alcançar quem não tem OS atribuída a ele.
  const orphanCustomerId = seed.workOrders.find((order) => order.id === OUTRA_OS)!.customerId;
  await mutateDbForTenant(TENANT, (draft) => {
    for (const order of draft.workOrders) {
      if (order.customerId === orphanCustomerId) order.assigneeId = "usr_ana";
    }
  });
  db = await readDb();
});

describe("escopo de leitura por responsável", () => {
  it("orderReadScope só filtra quem não tem orders:read", () => {
    expect(orderReadScope("technician", RAFAEL)).toEqual({ assigneeId: RAFAEL });
    expect(orderReadScope("owner", "usr_owner")).toEqual({});
    expect(orderReadScope("manager", "usr_manager")).toEqual({});
    expect(orderReadScope("attendant", "usr_ana")).toEqual({});
  });

  it("lista e detalhe de OS respeitam o responsável", async () => {
    const scoped = await listWorkOrders(TENANT, { assigneeId: RAFAEL, page: 1 });
    expect(scoped.items.length).toBeGreaterThan(0);
    const visibleIds = new Set(scoped.items.map((item) => item.id));
    for (const id of visibleIds) {
      expect(db.workOrders.find((order) => order.id === id)?.assigneeId).toBe(RAFAEL);
    }
    expect(visibleIds.has(OUTRA_OS)).toBe(false);

    expect(await getWorkOrderDetail(TENANT, OUTRA_OS, { assigneeId: RAFAEL })).toBeNull();
    const own = await getWorkOrderDetail(TENANT, PROPRIA_OS, { assigneeId: RAFAEL });
    expect(own?.order.id).toBe(PROPRIA_OS);
    // Sem escopo (dono/gestor/atendente) continua vendo qualquer OS do tenant.
    expect(await getWorkOrderDetail(TENANT, OUTRA_OS)).not.toBeNull();
  });

  it("clientes, orçamentos e fotos ficam restritos às OS do técnico", async () => {
    const otherOrder = db.workOrders.find((order) => order.id === OUTRA_OS)!;
    const ownOrder = db.workOrders.find((order) => order.id === PROPRIA_OS)!;
    const otherQuoteId = otherOrder.quoteId!;
    const ownQuoteId = ownOrder.quoteId!;

    const scopedCustomers = await listCustomers(TENANT, {}, { assigneeId: RAFAEL });
    expect(scopedCustomers.total).toBeLessThan(
      (await listCustomers(TENANT)).total,
    );
    expect(scopedCustomers.items.some((customer) => customer.id === ownOrder.customerId)).toBe(true);
    expect(scopedCustomers.items.some((customer) => customer.id === otherOrder.customerId)).toBe(false);

    expect(await getCustomerDetail(TENANT, otherOrder.customerId, { assigneeId: RAFAEL })).toBeNull();
    const ownCustomer = await getCustomerDetail(TENANT, ownOrder.customerId, { assigneeId: RAFAEL });
    expect(ownCustomer).not.toBeNull();
    for (const order of ownCustomer!.orders) {
      expect(db.workOrders.find((entry) => entry.id === order.id)?.assigneeId).toBe(RAFAEL);
    }
    for (const quote of ownCustomer!.quotes) {
      expect(quote.id).toBe(ownQuoteId);
    }

    const scopedQuotes = await listQuotes(TENANT, {}, { assigneeId: RAFAEL });
    expect(scopedQuotes.items.some((quote) => quote.id === ownQuoteId)).toBe(true);
    expect(scopedQuotes.items.some((quote) => quote.id === otherQuoteId)).toBe(false);
    expect(await getQuoteDetail(TENANT, otherQuoteId, { assigneeId: RAFAEL })).toBeNull();
    expect((await getQuoteDetail(TENANT, ownQuoteId, { assigneeId: RAFAEL }))?.quote.id).toBe(ownQuoteId);

    const photoOwn = { tenantId: TENANT, workOrderId: PROPRIA_OS };
    const photoOther = { tenantId: TENANT, workOrderId: OUTRA_OS };
    expect(canReadPhotoInDb("technician", RAFAEL, db, TENANT, photoOwn)).toBe(true);
    expect(canReadPhotoInDb("technician", RAFAEL, db, TENANT, photoOther)).toBe(false);
    expect(canReadPhotoInDb("owner", "usr_owner", db, TENANT, photoOther)).toBe(true);
    expect(canReadPhotoInDb("technician", RAFAEL, db, "tnt_higieniza", photoOwn)).toBe(false);
    // Foto só de orçamento: liberada apenas se o orçamento originou OS do técnico.
    expect(
      canReadPhotoInDb("technician", RAFAEL, db, TENANT, { tenantId: TENANT, quoteId: ownQuoteId }),
    ).toBe(true);
    expect(
      canReadPhotoInDb("technician", RAFAEL, db, TENANT, { tenantId: TENANT, quoteId: otherQuoteId }),
    ).toBe(false);
  });

  it("painel e entregas do técnico não incluem trabalho de outros responsáveis", async () => {
    const dashboard = await getDashboard(TENANT, { assigneeId: RAFAEL });
    expect(dashboard.recentOrders.length).toBeGreaterThan(0);
    for (const order of dashboard.recentOrders) {
      expect(db.workOrders.find((entry) => entry.id === order.id)?.assigneeId).toBe(RAFAEL);
    }
    expect(dashboard.recentOrders.some((order) => order.id === OUTRA_OS)).toBe(false);
    for (const item of dashboard.todayServices) {
      expect(item.assigneeId).toBe(RAFAEL);
    }
    expect(dashboard.customersCount).toBeLessThan(
      db.customers.filter((customer) => customer.tenantId === TENANT && !customer.deletedAt).length,
    );

    const deliveries = await listDeliveries(TENANT, new Date(), { assigneeId: RAFAEL });
    for (const item of [...deliveries.scheduled, ...deliveries.readyWithoutSchedule]) {
      expect(item.assigneeId).toBe(RAFAEL);
    }
    const fullDeliveries = await listDeliveries(TENANT, new Date());
    expect(
      [...deliveries.scheduled, ...deliveries.readyWithoutSchedule].length,
    ).toBeLessThanOrEqual([...fullDeliveries.scheduled, ...fullDeliveries.readyWithoutSchedule].length);
  });
});
