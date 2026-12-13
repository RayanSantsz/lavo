// @vitest-environment node
/**
 * Isolamento multi-tenant provado contra o seed real (tenant A = tnt_nimbus,
 * tenant B = tnt_higieniza). Nenhuma consulta pode atravessar a fronteira,
 * nem por lista, nem por busca, nem por leitura direta de id.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { __resetCacheForTests, readDb, resetDb } from "@/server/db/store";
import {
  buildWorkOrderRows,
  getCustomerDetail,
  getCustomerOptions,
  getQuoteDetail,
  getWorkOrderDetail,
  getEquipmentDetail,
  getMaintenanceContractDetail,
  listCustomers,
  listEquipment,
  listMaintenanceContracts,
  listQuotes,
  listWorkOrders,
} from "@/server/data/queries";
import type { DatabaseShape } from "@/domain/entities";

const TENANT_A = "tnt_nimbus";
const TENANT_B = "tnt_higieniza";

let db: DatabaseShape;

beforeAll(async () => {
  // Diretório temporário isolado definido em tests/setup.ts (LAVO_DATA_DIR).
  __resetCacheForTests();
  await resetDb();
  db = await readDb();
});

describe("o seed realmente tem dois tenants com dados", () => {
  it("contém os dois tenants e linhas de cada um", () => {
    expect(db.tenants.map((tenant) => tenant.id)).toEqual(expect.arrayContaining([TENANT_A, TENANT_B]));

    const customersA = db.customers.filter((customer) => customer.tenantId === TENANT_A);
    const customersB = db.customers.filter((customer) => customer.tenantId === TENANT_B);
    const ordersA = db.workOrders.filter((order) => order.tenantId === TENANT_A);
    const ordersB = db.workOrders.filter((order) => order.tenantId === TENANT_B);

    expect(customersA.length).toBeGreaterThan(0);
    expect(customersB.length).toBeGreaterThan(0);
    expect(ordersA.length).toBeGreaterThan(0);
    expect(ordersB.length).toBeGreaterThan(0);
    // ids do seed não se sobrepõem
    const idsA = new Set(customersA.map((customer) => customer.id));
    expect(customersB.some((customer) => idsA.has(customer.id))).toBe(false);
  });
});

describe("listCustomers", () => {
  it("cada tenant vê só os próprios clientes", async () => {
    const [a, b] = await Promise.all([listCustomers(TENANT_A), listCustomers(TENANT_B)]);
    const idsA = new Set(a.items.map((customer) => customer.id));
    const idsB = new Set(b.items.map((customer) => customer.id));

    expect(a.total).toBe(db.customers.filter((customer) => customer.tenantId === TENANT_A).length);
    expect(b.total).toBe(db.customers.filter((customer) => customer.tenantId === TENANT_B).length);
    expect([...idsA].some((id) => idsB.has(id))).toBe(false);

    // nomes do seed B nunca aparecem no tenant A e vice-versa
    expect(a.items.map((customer) => customer.name)).not.toContain("Sônia Ribeiro");
    expect(b.items.map((customer) => customer.name)).not.toContain("Ana Martins");
  });

  it("busca textual não vaza cliente de outro tenant", async () => {
    // "Ana Martins" existe no tenant A; buscar no tenant B deve dar zero.
    const searchB = await listCustomers(TENANT_B, { q: "Ana Martins" });
    expect(searchB.total).toBe(0);
    expect(searchB.items).toHaveLength(0);

    // telefone completo do cliente B não encontra nada no tenant A
    const searchA = await listCustomers(TENANT_A, { q: "5511987654321" });
    expect(searchA.total).toBe(0);
  });

  it("filtro por tipo continua escopado", async () => {
    const pjA = await listCustomers(TENANT_A, { type: "PJ" });
    expect(pjA.items.every((customer) => customer.type === "PJ")).toBe(true);
    expect(pjA.total).toBeGreaterThan(0);

    const pfB = await listCustomers(TENANT_B, { type: "PF" });
    expect(pfB.total).toBe(2);
    expect(pfB.items.map((customer) => customer.name).sort()).toEqual([
      "João Batista",
      "Sônia Ribeiro",
    ]);
  });
});

describe("listWorkOrders", () => {
  it("lista apenas OS do tenant pedido", async () => {
    const [a, b] = await Promise.all([listWorkOrders(TENANT_A), listWorkOrders(TENANT_B)]);

    expect(a.total).toBe(db.workOrders.filter((order) => order.tenantId === TENANT_A).length);
    expect(b.total).toBe(db.workOrders.filter((order) => order.tenantId === TENANT_B).length);
    expect(b.items.map((order) => order.id)).toEqual(["os_b01"]);
    expect(b.items[0]?.customerName).toBe("Sônia Ribeiro");

    const idsA = new Set(a.items.map((order) => order.id));
    expect(idsA.has("os_b01")).toBe(false);
  });

  it("busca por telefone não atravessa tenant", async () => {
    // telefone completo do cliente B (Sônia, +55 11 98765-4321) não existe no tenant A
    const searchA = await listWorkOrders(TENANT_A, { q: "5511987654321" });
    expect(searchA.total).toBe(0);

    const searchB = await listWorkOrders(TENANT_B, { q: "5511987654321" });
    expect(searchB.total).toBe(1);
  });

  it("filtro de status não atravessa tenant", async () => {
    const canceledB = await listWorkOrders(TENANT_B, { status: "cancelada" });
    expect(canceledB.total).toBe(0);
  });
});

describe("listQuotes", () => {
  it("tenant B não enxerga os orçamentos do tenant A", async () => {
    const [a, b] = await Promise.all([listQuotes(TENANT_A), listQuotes(TENANT_B)]);

    expect(a.total).toBe(db.quotes.filter((quote) => quote.tenantId === TENANT_A).length);
    expect(a.total).toBeGreaterThan(0);
    expect(b.total).toBe(0);
    expect(b.items).toHaveLength(0);
  });

  it("busca por número de orçamento não cruza tenant", async () => {
    const quote = db.quotes.find((entry) => entry.tenantId === TENANT_A)!;
    const fromB = await listQuotes(TENANT_B, { q: String(quote.number) });
    expect(fromB.total).toBe(0);
  });
});

describe("leitura direta por id nunca atravessa tenant", () => {
  it("getWorkOrderDetail(A, os_b01) é null", async () => {
    expect(await getWorkOrderDetail(TENANT_A, "os_b01")).toBeNull();
  });

  it("getWorkOrderDetail(B, OS do tenant A) é null", async () => {
    const orderA = db.workOrders.find((order) => order.tenantId === TENANT_A)!;
    expect(await getWorkOrderDetail(TENANT_B, orderA.id)).toBeNull();
  });

  it("getWorkOrderDetail devolve o detalhe completo dentro do tenant", async () => {
    const orderB = db.workOrders.find((order) => order.tenantId === TENANT_B)!;
    const detail = await getWorkOrderDetail(TENANT_B, orderB.id);
    expect(detail).not.toBeNull();
    expect(detail!.order.tenantId).toBe(TENANT_B);
    expect(detail!.customer.tenantId).toBe(TENANT_B);
    // filtros internos (pagamentos/fotos/agenda) também são do tenant
    expect(detail!.payments.every((payment) => payment.tenantId === TENANT_B)).toBe(true);
    expect(detail!.photos.every((photo) => photo.tenantId === TENANT_B)).toBe(true);
    expect(detail!.appointments.every((appointment) => appointment.tenantId === TENANT_B)).toBe(true);
  });

  it("getQuoteDetail(B, orçamento do tenant A) é null", async () => {
    const quoteA = db.quotes.find((quote) => quote.tenantId === TENANT_A)!;
    expect(await getQuoteDetail(TENANT_B, quoteA.id)).toBeNull();
    const valid = await getQuoteDetail(TENANT_A, quoteA.id);
    expect(valid?.quote.tenantId).toBe(TENANT_A);
  });

  it("getCustomerDetail(A, cliente do tenant B) é null", async () => {
    const customerB = db.customers.find((customer) => customer.tenantId === TENANT_B)!;
    expect(await getCustomerDetail(TENANT_A, customerB.id)).toBeNull();
    expect(await getCustomerDetail(TENANT_B, customerB.id)).not.toBeNull();
  });

  it("id inexistente em qualquer tenant é null", async () => {
    expect(await getWorkOrderDetail(TENANT_A, "os_inexistente")).toBeNull();
    expect(await getQuoteDetail(TENANT_A, "qte_inexistente")).toBeNull();
    expect(await getCustomerDetail(TENANT_A, "cus_inexistente")).toBeNull();
  });

  it("builders recebem o snapshot explicitamente e não cruzam tenants", () => {
    const rowsA = buildWorkOrderRows(
      db,
      db.workOrders.filter((order) => order.tenantId === TENANT_A),
      TENANT_A,
    );
    const rowsB = buildWorkOrderRows(
      db,
      db.workOrders.filter((order) => order.tenantId === TENANT_B),
      TENANT_B,
    );
    const customersA = new Set(
      db.customers.filter((customer) => customer.tenantId === TENANT_A).map((customer) => customer.id),
    );
    const customersB = new Set(
      db.customers.filter((customer) => customer.tenantId === TENANT_B).map((customer) => customer.id),
    );

    expect(rowsA.length).toBeGreaterThan(0);
    expect(rowsB.length).toBeGreaterThan(0);
    expect(rowsA.every((row) => customersA.has(row.customerId))).toBe(true);
    expect(rowsB.every((row) => customersB.has(row.customerId))).toBe(true);
  });
});

/**
 * REGRESSÃO CORRIGIDA: busca textual sem dígitos.
 * `server/data/queries.ts` usa `onlyDigits(row.customerPhone).includes(onlyDigits(term))`
 * sem exigir que o termo tenha dígitos: para busca textual ("Sônia", "zzz") o lado
 * direito vira "" e `String.includes("")` é sempre true — a busca devolve TUDO.
 * Linhas 227 (listQuotes), 351 (listWorkOrders) e 961 (getCustomerOptions).
 * O isolamento por tenant continua intacto; o defeito é de relevância de busca.
 * Estes testes garantem que a correção não regrida.
 */
describe("débito conhecido: busca textual sem dígitos devolve tudo", () => {
  it("listWorkOrders(TENANT_A, q='Sônia') deveria ser 0", async () => {
    const result = await listWorkOrders(TENANT_A, { q: "Sônia" });
    expect(result.total).toBe(0);
  });

  it("listQuotes(TENANT_A, q='zzz') deveria ser 0", async () => {
    const result = await listQuotes(TENANT_A, { q: "zzz" });
    expect(result.total).toBe(0);
  });

  it("getCustomerOptions(TENANT_A, 'zzz') deveria ser vazio", async () => {
    const result = await getCustomerOptions(TENANT_A, "zzz");
    expect(result).toHaveLength(0);
  });
});

describe("climatização entre tenants", () => {
  it("equipamentos e contratos ficam escopados por tenant", async () => {
    const [equipmentA, equipmentB, contractsA, contractsB] = await Promise.all([
      listEquipment(TENANT_A),
      listEquipment(TENANT_B),
      listMaintenanceContracts(TENANT_A),
      listMaintenanceContracts(TENANT_B),
    ]);

    expect(equipmentA.total).toBe(db.equipment.filter((item) => item.tenantId === TENANT_A).length);
    expect(equipmentB.total).toBe(db.equipment.filter((item) => item.tenantId === TENANT_B).length);
    expect(equipmentB.items.map((item) => item.id)).not.toContain("eqp_02");
    expect(contractsA.total).toBeGreaterThan(0);
    expect(contractsB.total).toBe(0);
  });

  it("detalhe de equipamento e contrato não atravessa tenant", async () => {
    const [equipment, contract, equipmentCross, contractCross] = await Promise.all([
      getEquipmentDetail(TENANT_A, "eqp_02"),
      getMaintenanceContractDetail(TENANT_A, "ctr_01"),
      getEquipmentDetail(TENANT_B, "eqp_02"),
      getMaintenanceContractDetail(TENANT_B, "ctr_01"),
    ]);

    expect(equipment?.equipment.id).toBe("eqp_02");
    expect(contract?.contract.id).toBe("ctr_01");
    expect(equipmentCross).toBeNull();
    expect(contractCross).toBeNull();
  });
});

