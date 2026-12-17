// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import { buildCustomerExport } from "@/server/services/lgpd-export";

describe("exportação LGPD do cliente", () => {
  it("inclui só os dados do cliente, sem token público nem chave de storage", () => {
    const db = createSeedDatabase();
    const tenantId = "tnt_nimbus";
    const customer = db.customers.find(
      (entry) =>
        entry.tenantId === tenantId &&
        db.workOrders.some((order) => order.tenantId === tenantId && order.customerId === entry.id),
    )!;

    const payload = buildCustomerExport(db, tenantId, customer.id)!;
    expect(payload.customer.id).toBe(customer.id);
    expect(payload.customer).not.toHaveProperty("tenantId");
    expect(payload.orders.every((order) => order.customerId === customer.id)).toBe(true);
    expect(payload.orders.every((order) => !("tenantId" in order))).toBe(true);
    for (const quote of payload.quotes) {
      expect(quote).not.toHaveProperty("publicToken");
      expect(quote).not.toHaveProperty("tenantId");
    }
    for (const photo of payload.photos) {
      expect(photo).not.toHaveProperty("key");
      expect(photo).not.toHaveProperty("tenantId");
    }
    expect(payload.payments.every((payment) => !("tenantId" in payment))).toBe(true);
    expect(payload.audit.every((log) => !("tenantId" in log))).toBe(true);
  });

  it("não exporta cliente de outro tenant", () => {
    const db = createSeedDatabase();
    const customerA = db.customers.find((entry) => entry.tenantId === "tnt_nimbus")!;
    const customerB = db.customers.find((entry) => entry.tenantId === "tnt_higieniza")!;
    expect(buildCustomerExport(db, "tnt_higieniza", customerA.id)).toBeNull();
    expect(buildCustomerExport(db, "tnt_nimbus", customerB.id)).toBeNull();
    expect(buildCustomerExport(db, "tnt_nimbus", "cus_inexistente")).toBeNull();
  });
});
