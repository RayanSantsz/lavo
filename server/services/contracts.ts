import "server-only";
import { randomUUID } from "node:crypto";
import type {
  Appointment,
  Customer,
  DatabaseShape,
  Equipment,
  MaintenanceContract,
  MaintenanceVisit,
  Site,
  WorkOrder,
  WorkOrderItem,
} from "@/domain/entities";
import { checklistForServices } from "@/domain/checklists";
import { nextVisitDate, periodKey } from "@/domain/contracts";
import type { WorkOrderStage } from "@/domain/work-order/status";
import { recordAudit } from "@/server/services/audit";

export interface GenerateVisitInput {
  db: DatabaseShape;
  tenantId: string;
  contract: MaintenanceContract;
  visit: MaintenanceVisit;
  customer: Customer;
  site?: Site;
  equipment: Equipment[];
  actorId: string;
  now: string;
}

export interface GenerateVisitResult {
  error?: string;
  order?: WorkOrder;
}

/**
 * Gera a OS e o agendamento de uma visita preventiva. Idempotente por visita:
 * se já existe OS vinculada, devolve a existente sem duplicar.
 */
export function generateVisitOrder(input: GenerateVisitInput): GenerateVisitResult {
  const { db, tenantId, contract, visit, customer, site, equipment, actorId, now } = input;

  if (visit.workOrderId) {
    const existing = db.workOrders.find((order) => order.id === visit.workOrderId);
    if (existing) return { order: existing };
  }
  if (visit.status === "concluida" || visit.status === "cancelada") {
    return { error: "Esta visita não pode mais gerar uma OS." };
  }
  if (equipment.length === 0) {
    return { error: "O contrato não tem equipamentos vinculados." };
  }
  if (contract.status !== "ativa") {
    return { error: "Apenas contratos ativos podem gerar visitas." };
  }

  const contractValue =
    contract.billingMode === "por_visita"
      ? (contract.perVisitValueCents ?? 0)
      : (contract.monthlyValueCents ?? 0);
  const baseValue = Math.max(1, Math.floor(contractValue / equipment.length));
  const remainder = Math.max(0, contractValue - baseValue * equipment.length);
  const services = ["manutencao_ar", "higienizacao_ar"] as const;

  const items: WorkOrderItem[] = equipment.map((unit, index) => {
    const stage: WorkOrderStage = "recebido";
    return {
      id: randomUUID(),
      piece: `${unit.brand} ${unit.model}${unit.environment ? ` — ${unit.environment}` : ""}`,
      line: "climatizacao",
      services: [...services],
      equipmentId: unit.id,
      checklist: checklistForServices([...services]),
      stage,
      priceCents: baseValue + (index < remainder ? 1 : 0),
      stageHistory: [{ stage, at: now, by: actorId }],
    };
  });

  const start = new Date(visit.dueDate);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  const order: WorkOrder = {
    id: `os_${randomUUID()}`,
    tenantId,
    number: nextWorkOrderNumber(db, tenantId),
    customerId: customer.id,
    line: "climatizacao",
    siteId: site?.id,
    contractId: contract.id,
    status: "aprovada",
    items,
    deadline: end.toISOString(),
    scheduledAt: start.toISOString(),
    address: site?.address ? { ...site.address } : customer.address ? { ...customer.address } : undefined,
    totalCents: items.reduce((sum, item) => sum + item.priceCents, 0),
    notes: `Visita preventiva do contrato ${contract.code}.`,
    assigneeId: contract.assigneeId,
    createdAt: now,
    updatedAt: now,
    createdBy: actorId,
  };
  db.workOrders.push(order);

  const appointment: Appointment = {
    id: `apt_${randomUUID()}`,
    tenantId,
    workOrderId: order.id,
    type: "manutencao",
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    assigneeId: contract.assigneeId,
    contractId: contract.id,
    notes: `Preventiva ${contract.code}`,
    createdAt: now,
  };
  db.appointments.push(appointment);

  visit.workOrderId = order.id;
  visit.appointmentId = appointment.id;
  visit.status = "agendada";
  contract.nextVisitAt = nextPlannedDate(db, contract, visit) ?? visit.dueDate;
  contract.updatedAt = now;

  recordAudit(
    db,
    {
      tenantId,
      actorId,
      action: "maintenance.visit_generated",
      entity: "WorkOrder",
      entityId: order.id,
      after: { contractId: contract.id, visitId: visit.id, equipment: equipment.length, totalCents: order.totalCents },
    },
    now,
  );

  return { order };
}

/** Marca a visita da OS como concluída e garante a próxima visita prevista. */
export function completeVisitForOrder(db: DatabaseShape, order: WorkOrder, actorId: string, now: string) {
  if (!order.contractId) return;
  const visit = db.maintenanceVisits.find((entry) => entry.workOrderId === order.id);
  if (!visit) return;
  if (visit.status !== "concluida") {
    visit.status = "concluida";
    visit.completedAt = now;
  }
  const contract = db.maintenanceContracts.find((entry) => entry.id === order.contractId);
  if (!contract || contract.status !== "ativa") return;

  const pending = db.maintenanceVisits
    .filter((entry) => entry.contractId === contract.id && entry.id !== visit.id && entry.status !== "cancelada")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (pending.length === 0) {
    const dueDate = nextVisitDate(new Date(visit.dueDate), contract.frequency);
    const next: MaintenanceVisit = {
      id: `mvi_${randomUUID()}`,
      tenantId: order.tenantId,
      contractId: contract.id,
      periodKey: periodKey(dueDate),
      dueDate: dueDate.toISOString(),
      status: "prevista",
      createdAt: now,
    };
    db.maintenanceVisits.push(next);
    contract.nextVisitAt = next.dueDate;
  } else {
    contract.nextVisitAt = pending[0]!.dueDate;
  }
  contract.updatedAt = now;
  recordAudit(
    db,
    {
      tenantId: order.tenantId,
      actorId,
      action: "maintenance.visit_completed",
      entity: "MaintenanceVisit",
      entityId: visit.id,
      after: { contractId: contract.id, nextVisitAt: contract.nextVisitAt },
    },
    now,
  );
}

function nextPlannedDate(db: DatabaseShape, contract: MaintenanceContract, current: MaintenanceVisit) {
  const next = db.maintenanceVisits
    .filter(
      (entry) =>
        entry.contractId === contract.id &&
        entry.id !== current.id &&
        entry.status !== "cancelada" &&
        entry.dueDate > current.dueDate,
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  return next?.dueDate;
}

function nextWorkOrderNumber(db: DatabaseShape, tenantId: string) {
  return (
    db.workOrders.reduce(
      (max, order) => (order.tenantId === tenantId && order.number > max ? order.number : max),
      0,
    ) + 1
  );
}
