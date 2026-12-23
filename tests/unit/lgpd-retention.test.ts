// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import {
  ANONYMIZED_NAME,
  ANONYMIZED_PHONE,
  applyLgpdRetention,
} from "@/server/services/lgpd-retention";

const NOW = new Date("2026-12-15T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

describe("retenção e expurgo LGPD", () => {
  it("pseudonimiza cliente com soft delete há mais de 30 dias e preserva o financeiro", () => {
    const db = createSeedDatabase();
    const tenantId = "tnt_nimbus";
    const order = db.workOrders.find((entry) => entry.tenantId === tenantId)!;
    const customer = db.customers.find(
      (entry) => entry.tenantId === tenantId && entry.id === order.customerId,
    )!;
    customer.deletedAt = daysAgo(45);
    customer.email = "titular@exemplo.com";
    customer.document = "12345678909";
    customer.notes = "portão azul, cachorro no quintal";
    order.address = { street: "Rua A", number: "1", district: "Centro", city: "Salvador", state: "BA", cep: "40000-000" };
    order.notes = "observação do cliente";
    order.internalNotes = "nota interna";
    const quote = db.quotes.find(
      (entry) => entry.tenantId === tenantId && entry.customerId === customer.id,
    );
    if (quote) {
      quote.notes = "nota do orçamento";
      quote.travel = {
        originLabel: "Rua A, 1",
        destinationLabel: "Rua B, 2",
        distanceKm: 1,
        billableKm: 2,
        rateCentsPerKm: 100,
        totalCents: 200,
        roundTrip: true,
      };
    }
    db.sites.push({
      id: "site_lgpd_test",
      tenantId,
      customerId: customer.id,
      label: "Casa",
      address: { street: "Rua A", number: "1", district: "Centro", city: "Salvador", state: "BA", cep: "40000-000" },
      isPrimary: false,
      createdAt: daysAgo(50),
      updatedAt: daysAgo(50),
    });
    const photoKey = `${tenantId}/${order.id}/antes.jpg`;
    db.photos.push(
      {
        id: "ph_lgpd_test",
        tenantId,
        workOrderId: order.id,
        kind: "antes",
        key: photoKey,
        contentType: "image/jpeg",
        size: 10,
        createdAt: daysAgo(40),
        createdBy: customer.createdBy,
      },
      {
        id: "ph_lgpd_equipment",
        tenantId,
        equipmentId: db.equipment.find(
          (entry) => entry.tenantId === tenantId && entry.customerId === customer.id,
        )?.id ?? "eqp_lgpd_test",
        kind: "detalhe",
        key: `${tenantId}/equipment/detalhe.jpg`,
        contentType: "image/jpeg",
        size: 10,
        createdAt: daysAgo(40),
        createdBy: customer.createdBy,
      },
    );
    if (!db.equipment.some((entry) => entry.tenantId === tenantId && entry.customerId === customer.id)) {
      db.equipment.push({
        id: "eqp_lgpd_test",
        tenantId,
        customerId: customer.id,
        siteId: "site_lgpd_test",
        type: "split_hi_wall",
        brand: "Teste",
        model: "X",
        btu: 9000,
        status: "ativo",
        createdAt: daysAgo(50),
        updatedAt: daysAgo(50),
        createdBy: customer.createdBy,
      });
    }
    db.auditLogs.push(
      {
        id: "aud_pii",
        tenantId,
        actorId: customer.createdBy,
        action: "customer.updated",
        entity: "Customer",
        entityId: customer.id,
        before: { name: customer.name, phone: customer.phone },
        after: { name: "Outro", phone: "000", changedFields: ["phone"] },
        createdAt: daysAgo(20),
      },
      {
        id: "aud_old",
        tenantId,
        actorId: customer.createdBy,
        action: "work_order.updated",
        entity: "WorkOrder",
        entityId: "os_other",
        createdAt: daysAgo(365 * 3),
      },
      {
        id: "aud_fin_3y",
        tenantId,
        actorId: customer.createdBy,
        action: "payment.created",
        entity: "Payment",
        entityId: "pay_other",
        createdAt: daysAgo(365 * 3),
      },
      {
        id: "aud_fin_6y",
        tenantId,
        actorId: customer.createdBy,
        action: "payment.created",
        entity: "Payment",
        entityId: "pay_other2",
        createdAt: daysAgo(365 * 6),
      },
      {
        id: "aud_reason",
        tenantId,
        actorId: customer.createdBy,
        action: "quote.approved",
        entity: "Quote",
        entityId: quote?.id ?? "qte_x",
        after: { status: "aprovado", approver: "Maria Souza", reason: "Cliente aprovou no portão" },
        createdAt: daysAgo(5),
      },
    );
    const paymentsBefore = db.payments.length;

    const report = applyLgpdRetention(db, NOW);

    expect(report.anonymizedCustomers).toContain(customer.id);
    expect(customer.name).toBe(ANONYMIZED_NAME);
    expect(customer.phone).toBe(ANONYMIZED_PHONE);
    expect(customer.email).toBeUndefined();
    expect(customer.document).toBeUndefined();
    expect(customer.address).toBeUndefined();
    expect(customer.notes).toBeUndefined();
    expect(customer.consent.granted).toBe(false);
    expect(order.address).toBeUndefined();
    expect(order.notes).toBeUndefined();
    expect(order.internalNotes).toBeUndefined();
    if (quote) {
      expect(quote.notes).toBeUndefined();
      expect(quote.travel).toBeUndefined();
    }
    expect(db.sites.some((site) => site.id === "site_lgpd_test")).toBe(false);
    expect(db.photos.some((photo) => photo.id === "ph_lgpd_test")).toBe(false);
    expect(db.photos.some((photo) => photo.id === "ph_lgpd_equipment")).toBe(false);
    expect(report.removedPhotos).toContain(photoKey);
    expect(db.payments.length).toBe(paymentsBefore);

    const scrubbed = db.auditLogs.find((log) => log.id === "aud_pii");
    expect(scrubbed?.before).not.toHaveProperty("name");
    expect(scrubbed?.before).not.toHaveProperty("phone");
    expect(scrubbed?.after).toMatchObject({ changedFields: ["phone"] });
    const scrubbedReason = db.auditLogs.find((log) => log.id === "aud_reason");
    expect(scrubbedReason?.after).toEqual({ status: "aprovado" });
    expect(JSON.stringify(scrubbedReason ?? {})).not.toContain("Maria Souza");
    expect(JSON.stringify(scrubbedReason ?? {})).not.toContain("Cliente aprovou");
    expect(db.auditLogs.some((log) => log.id === "aud_old")).toBe(false);
    expect(db.auditLogs.some((log) => log.id === "aud_fin_3y")).toBe(true);
    expect(db.auditLogs.some((log) => log.id === "aud_fin_6y")).toBe(false);
    expect(db.auditLogs.some((log) => log.action === "customer.anonymized")).toBe(true);

    const again = applyLgpdRetention(db, NOW);
    expect(again.anonymizedCustomers).toHaveLength(0);
    expect(again.removedPhotos).toHaveLength(0);
    expect(again.scrubbedAudit).toBe(0);
    expect(again.purgedAudit).toBe(0);
  });

  it("não toca cliente recente, ativo ou de outro tenant", () => {
    const db = createSeedDatabase();
    const tenantId = "tnt_nimbus";
    const customers = db.customers.filter((entry) => entry.tenantId === tenantId);
    const recent = customers[0]!;
    recent.deletedAt = daysAgo(10);
    const recentName = recent.name;
    const active = customers.find((entry) => !entry.deletedAt)!;
    const activeName = active.name;
    const otherTenant = db.customers.find((entry) => entry.tenantId === "tnt_higieniza")!;
    const otherName = otherTenant.name;

    applyLgpdRetention(db, NOW);

    expect(recent.name).toBe(recentName);
    expect(active.name).toBe(activeName);
    expect(otherTenant.name).toBe(otherName);
  });
});
