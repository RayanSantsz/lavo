// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import { generateVisitOrder, completeVisitForOrder } from "@/server/services/contracts";

const NOW = "2026-12-12T12:00:00.000Z";

function setup() {
  const db = createSeedDatabase();
  const tenantId = "tnt_nimbus";
  const contract = db.maintenanceContracts.find((entry) => entry.id === "ctr_02")!;
  const visit = db.maintenanceVisits.find((entry) => entry.id === "mvi_05")!;
  const customer = db.customers.find((entry) => entry.id === contract.customerId)!;
  const site = db.sites.find((entry) => entry.id === contract.siteId);
  const equipment = db.equipment.filter((entry) =>
    db.maintenanceContractEquipment.some(
      (link) => link.contractId === contract.id && link.equipmentId === entry.id,
    ),
  );
  return { db, tenantId, contract, visit, customer, site, equipment };
}

describe("geração e conclusão de visitas preventivas", () => {
  it("gera uma OS idempotente com itens por equipamento e agendamento", () => {
    const { db, tenantId, contract, visit, customer, site, equipment } = setup();
    const beforeOrders = db.workOrders.length;
    const beforeAppointments = db.appointments.length;

    const result = generateVisitOrder({
      db,
      tenantId,
      contract,
      visit,
      customer,
      site,
      equipment,
      actorId: "usr_owner",
      now: NOW,
    });

    expect(result.error).toBeUndefined();
    expect(result.order).toBeTruthy();
    expect(db.workOrders.length).toBe(beforeOrders + 1);
    expect(db.appointments.length).toBe(beforeAppointments + 1);
    expect(visit.status).toBe("agendada");
    expect(visit.workOrderId).toBe(result.order?.id);
    expect(result.order?.items).toHaveLength(2);
    expect(result.order?.items.every((item) => item.equipmentId && item.checklist?.length)).toBe(true);
    expect(result.order?.line).toBe("climatizacao");
    expect(result.order?.contractId).toBe(contract.id);
    expect(result.order?.totalCents).toBe(45000);

    const again = generateVisitOrder({
      db,
      tenantId,
      contract,
      visit,
      customer,
      site,
      equipment,
      actorId: "usr_owner",
      now: NOW,
    });
    expect(again.order?.id).toBe(result.order?.id);
    expect(db.workOrders.length).toBe(beforeOrders + 1);
  });

  it("ao concluir a OS, marca a visita e cria a próxima prevista", () => {
    const { db, tenantId, contract, visit, customer, site, equipment } = setup();
    const generated = generateVisitOrder({
      db,
      tenantId,
      contract,
      visit,
      customer,
      site,
      equipment,
      actorId: "usr_owner",
      now: NOW,
    });
    const order = generated.order!;
    const beforeVisits = db.maintenanceVisits.length;

    completeVisitForOrder(db, order, "usr_owner", NOW);

    expect(visit.status).toBe("concluida");
    expect(visit.completedAt).toBe(NOW);
    expect(db.maintenanceVisits.length).toBe(beforeVisits + 1);
    const next = db.maintenanceVisits
      .filter((entry) => entry.contractId === contract.id && entry.id !== visit.id)
      .at(-1);
    expect(next?.status).toBe("prevista");
    expect(contract.nextVisitAt).toBe(next?.dueDate);
  });
});
