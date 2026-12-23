"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertCan } from "@/domain/permissions";
import type {
  ContractInvoice,
  DatabaseShape,
  MaintenanceContract,
  MaintenanceContractEquipment,
  MaintenanceVisit,
} from "@/domain/entities";
import { nextVisitDate, periodKey, visitsPerYear } from "@/domain/contracts";
import { maintenanceContractSchema } from "@/lib/schemas";
import { planFor } from "@/domain/plans";
import { requireActionUser } from "@/server/auth/session";
import { mutateDbForTenant } from "@/server/db/store";
import { recordAudit } from "@/server/services/audit";
import { generateVisitOrder } from "@/server/services/contracts";
import { parseDateOnly } from "@/server/services/dates";
import { parseCurrencyToCents } from "@/lib/masks";

export interface ContractActionState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: string;
}

function readForm(formData: FormData) {
  return {
    customerId: String(formData.get("customerId") ?? "").trim(),
    siteId: String(formData.get("siteId") ?? "").trim(),
    frequency: String(formData.get("frequency") ?? "mensal"),
    billingMode: String(formData.get("billingMode") ?? "mensal"),
    startDate: String(formData.get("startDate") ?? "").trim(),
    endDate: String(formData.get("endDate") ?? "").trim() || undefined,
    monthlyValueCents: parseCurrencyToCents(String(formData.get("monthlyValueCents") ?? "0")),
    perVisitValueCents: parseCurrencyToCents(String(formData.get("perVisitValueCents") ?? "0")),
    assigneeId: String(formData.get("assigneeId") ?? "").trim() || undefined,
    pmocEnabled: String(formData.get("pmocEnabled") ?? "off"),
    technicalResponsibleName: String(formData.get("technicalResponsibleName") ?? "").trim() || undefined,
    technicalResponsibleDocument: String(formData.get("technicalResponsibleDocument") ?? "").trim() || undefined,
    artNumber: String(formData.get("artNumber") ?? "").trim() || undefined,
    notes: String(formData.get("notes") ?? "").trim() || undefined,
    equipmentIds: formData.getAll("equipmentIds").map(String).filter(Boolean),
  };
}

function nextContractCode(db: DatabaseShape, tenantId: string) {
  const highest = db.maintenanceContracts.reduce((max, contract) => {
    if (contract.tenantId !== tenantId) return max;
    const value = Number(contract.code.replace(/\D/g, ""));
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  return `CT-${String(highest + 1).padStart(4, "0")}`;
}

/** Gera as visitas previstas do primeiro ano do contrato. */
function buildPlannedVisits(
  contract: MaintenanceContract,
  start: Date,
  endDate: Date | undefined,
  now: string,
): MaintenanceVisit[] {
  const maxVisits = endDate ? 24 : visitsPerYear(contract.frequency);
  const limit = endDate ?? new Date(start.getTime() + 366 * 86_400_000);
  const visits: MaintenanceVisit[] = [];
  let due = new Date(start);
  for (let index = 0; index < maxVisits && due <= limit; index += 1) {
    visits.push({
      id: `mvi_${randomUUID()}`,
      tenantId: contract.tenantId,
      contractId: contract.id,
      periodKey: periodKey(due),
      dueDate: due.toISOString(),
      status: "prevista",
      createdAt: now,
    });
    due = nextVisitDate(due, contract.frequency);
  }
  return visits;
}

export async function createMaintenanceContractAction(
  _prev: ContractActionState,
  formData: FormData,
): Promise<ContractActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "contracts:write");

  const parsed = maintenanceContractSchema.safeParse(readForm(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const start = parseDateOnly(parsed.data.startDate, 9);
  if (!start) return { fieldErrors: { startDate: ["Informe uma data de início válida."] } };
  const end = parsed.data.endDate ? parseDateOnly(parsed.data.endDate, 18) : undefined;
  if (parsed.data.endDate && !end) {
    return { fieldErrors: { endDate: ["Informe uma data de término válida."] } };
  }
  if (end && end.getTime() <= start.getTime()) {
    return { fieldErrors: { endDate: ["O término deve ser posterior ao início."] } };
  }

  const now = new Date().toISOString();
  let outcome: { error?: string; contractId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; contractId?: string }>(user.tenantId, (db) => {
      const customer = db.customers.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.customerId && !entry.deletedAt,
      );
      if (!customer) return { error: "Cliente não encontrado." };
      const site = db.sites.find(
        (entry) =>
          entry.tenantId === user.tenantId &&
          entry.id === parsed.data.siteId &&
          entry.customerId === customer.id &&
          !entry.deletedAt,
      );
      if (!site) return { error: "Local de atendimento não encontrado." };
      const equipment = db.equipment.filter(
        (entry) =>
          entry.tenantId === user.tenantId &&
          entry.customerId === customer.id &&
          entry.siteId === site.id &&
          !entry.deletedAt &&
          parsed.data.equipmentIds.includes(entry.id),
      );
      if (equipment.length !== parsed.data.equipmentIds.length) {
        return { error: "Selecione equipamentos válidos deste cliente e local." };
      }

      const plan = planFor(
        db.subscriptions.find((entry) => entry.tenantId === user.tenantId)?.plan ??
          db.tenants.find((entry) => entry.id === user.tenantId)?.plan ??
          "essencial",
      );
      const usedContracts = db.maintenanceContracts.filter(
        (entry) => entry.tenantId === user.tenantId && entry.status === "ativa" && !entry.deletedAt,
      ).length;
      if (usedContracts >= plan.limits.contracts) {
        return { error: `O plano ${plan.name} permite ${plan.limits.contracts} contratos ativos. Faça upgrade em Assinatura para continuar.` };
      }

      const contract: MaintenanceContract = {
        id: `ctr_${randomUUID()}`,
        tenantId: user.tenantId,
        customerId: customer.id,
        siteId: site.id,
        code: nextContractCode(db, user.tenantId),
        status: "ativa",
        frequency: parsed.data.frequency,
        billingMode: parsed.data.billingMode,
        startDate: start.toISOString(),
        endDate: end?.toISOString(),
        monthlyValueCents: parsed.data.monthlyValueCents || undefined,
        perVisitValueCents: parsed.data.perVisitValueCents || undefined,
        nextVisitAt: undefined,
        assigneeId: parsed.data.assigneeId,
        pmocEnabled: parsed.data.pmocEnabled,
        technicalResponsibleName: parsed.data.technicalResponsibleName,
        technicalResponsibleDocument: parsed.data.technicalResponsibleDocument,
        artNumber: parsed.data.artNumber,
        notes: parsed.data.notes,
        createdAt: now,
        updatedAt: now,
        createdBy: user.id,
      };

      const visits = buildPlannedVisits(contract, start, end ?? undefined, now);
      contract.nextVisitAt = visits[0]?.dueDate;
      db.maintenanceContracts.push(contract);
      db.maintenanceVisits.push(...visits);
      for (const unit of equipment) {
        const link: MaintenanceContractEquipment = {
          tenantId: user.tenantId,
          contractId: contract.id,
          equipmentId: unit.id,
          createdAt: now,
        };
        db.maintenanceContractEquipment.push(link);
      }

      if (contract.billingMode === "mensal" && contract.monthlyValueCents) {
        const invoice: ContractInvoice = {
          id: `cinv_${randomUUID()}`,
          tenantId: user.tenantId,
          contractId: contract.id,
          periodKey: periodKey(start),
          amountCents: contract.monthlyValueCents,
          dueDate: start.toISOString(),
          status: "aberta",
          createdAt: now,
        };
        db.contractInvoices.push(invoice);
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "contract.created",
          entity: "MaintenanceContract",
          entityId: contract.id,
          after: {
            code: contract.code,
            frequency: contract.frequency,
            equipment: equipment.length,
            visits: visits.length,
          },
        },
        now,
      );
      return { contractId: contract.id };
    });
  } catch (error) {
    console.error("[contracts:create]", error);
    return { error: "Não foi possível criar o contrato. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };
  if (!outcome.contractId) return { error: "Não foi possível criar o contrato." };
  revalidatePath("/contratos");
  revalidatePath("/");
  redirect(`/contratos/${outcome.contractId}?criado=1`);
}

export async function updateMaintenanceContractAction(
  contractId: string,
  _prev: ContractActionState,
  formData: FormData,
): Promise<ContractActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "contracts:write");

  const parsed = maintenanceContractSchema.safeParse(readForm(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const start = parseDateOnly(parsed.data.startDate, 9);
  if (!start) return { fieldErrors: { startDate: ["Informe uma data de início válida."] } };
  const end = parsed.data.endDate ? parseDateOnly(parsed.data.endDate, 18) : undefined;

  const now = new Date().toISOString();
  let outcome: { error?: string; success?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; success?: string }>(user.tenantId, (db) => {
      const contract = db.maintenanceContracts.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === contractId && !entry.deletedAt,
      );
      if (!contract) return { error: "Contrato não encontrado." };
      const customer = db.customers.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.customerId && !entry.deletedAt,
      );
      if (!customer) return { error: "Cliente não encontrado." };
      const site = db.sites.find(
        (entry) =>
          entry.tenantId === user.tenantId &&
          entry.id === parsed.data.siteId &&
          entry.customerId === customer.id &&
          !entry.deletedAt,
      );
      if (!site) return { error: "Local de atendimento não encontrado." };
      const equipment = db.equipment.filter(
        (entry) =>
          entry.tenantId === user.tenantId &&
          entry.customerId === customer.id &&
          entry.siteId === site.id &&
          !entry.deletedAt &&
          parsed.data.equipmentIds.includes(entry.id),
      );
      if (equipment.length !== parsed.data.equipmentIds.length) {
        return { error: "Selecione equipamentos válidos deste cliente e local." };
      }

      const before = { status: contract.status, frequency: contract.frequency };
      contract.customerId = customer.id;
      contract.siteId = site.id;
      contract.frequency = parsed.data.frequency;
      contract.billingMode = parsed.data.billingMode;
      contract.startDate = start.toISOString();
      contract.endDate = end?.toISOString();
      contract.monthlyValueCents = parsed.data.monthlyValueCents || undefined;
      contract.perVisitValueCents = parsed.data.perVisitValueCents || undefined;
      contract.assigneeId = parsed.data.assigneeId;
      contract.pmocEnabled = parsed.data.pmocEnabled;
      contract.technicalResponsibleName = parsed.data.technicalResponsibleName;
      contract.technicalResponsibleDocument = parsed.data.technicalResponsibleDocument;
      contract.artNumber = parsed.data.artNumber;
      contract.notes = parsed.data.notes;
      contract.updatedAt = now;

      db.maintenanceContractEquipment = db.maintenanceContractEquipment.filter(
        (link) => !(link.tenantId === user.tenantId && link.contractId === contract.id),
      );
      for (const unit of equipment) {
        db.maintenanceContractEquipment.push({
          tenantId: user.tenantId,
          contractId: contract.id,
          equipmentId: unit.id,
          createdAt: now,
        });
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "contract.updated",
          entity: "MaintenanceContract",
          entityId: contract.id,
          before,
          after: { status: contract.status, frequency: contract.frequency, equipment: equipment.length },
        },
        now,
      );
      return { success: "Contrato atualizado." };
    });
  } catch (error) {
    console.error("[contracts:update]", error);
    return { error: "Não foi possível atualizar o contrato." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath("/contratos");
  revalidatePath(`/contratos/${contractId}`);
  revalidatePath("/");
  return { success: outcome.success };
}

export async function endMaintenanceContractAction(contractId: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "contracts:write");
  const now = new Date().toISOString();
  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const contract = db.maintenanceContracts.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === contractId && !entry.deletedAt,
      );
      if (!contract) return { error: "Contrato não encontrado." };
      if (contract.status === "encerrada") return { error: "Este contrato já está encerrado." };
      contract.status = "encerrada";
      contract.endDate = contract.endDate ?? now;
      contract.nextVisitAt = undefined;
      contract.updatedAt = now;
      for (const visit of db.maintenanceVisits) {
        if (visit.tenantId === user.tenantId && visit.contractId === contract.id && visit.status === "prevista") {
          visit.status = "cancelada";
        }
      }
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "contract.ended",
          entity: "MaintenanceContract",
          entityId: contract.id,
          before: { status: "ativa" },
          after: { status: contract.status },
        },
        now,
      );
      return {};
    });
  } catch (error) {
    console.error("[contracts:end]", error);
    return { error: "Não foi possível encerrar o contrato." };
  }
  if (outcome.error) return { error: outcome.error };
  revalidatePath("/contratos");
  revalidatePath(`/contratos/${contractId}`);
  revalidatePath("/");
  return {};
}

export async function generateMaintenanceVisitAction(
  contractId: string,
  visitId?: string,
): Promise<{ error?: string; orderId?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "maintenance:generate");
  const now = new Date().toISOString();

  let outcome: { error?: string; orderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; orderId?: string }>(user.tenantId, (db) => {
      const contract = db.maintenanceContracts.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === contractId && !entry.deletedAt,
      );
      if (!contract) return { error: "Contrato não encontrado." };
      if (contract.status !== "ativa") return { error: "Ative o contrato para gerar visitas." };
      const customer = db.customers.find((entry) => entry.id === contract.customerId);
      if (!customer) return { error: "Cliente do contrato não encontrado." };
      const site = db.sites.find((entry) => entry.id === contract.siteId);
      const equipment = db.equipment.filter(
        (entry) =>
          entry.tenantId === user.tenantId &&
          !entry.deletedAt &&
          db.maintenanceContractEquipment.some(
            (link) => link.contractId === contract.id && link.equipmentId === entry.id,
          ),
      );
      const visit =
        (visitId
          ? db.maintenanceVisits.find(
              (entry) => entry.tenantId === user.tenantId && entry.id === visitId && entry.contractId === contract.id,
            )
          : undefined) ??
        db.maintenanceVisits
          .filter(
            (entry) =>
              entry.tenantId === user.tenantId &&
              entry.contractId === contract.id &&
              !entry.workOrderId &&
              (entry.status === "prevista" || entry.status === "atrasada"),
          )
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

      if (!visit) return { error: "Não há visita prevista para gerar a OS." };
      const result = generateVisitOrder({
        db,
        tenantId: user.tenantId,
        contract,
        visit,
        customer,
        site,
        equipment,
        actorId: user.id,
        now,
      });
      if (result.error) return { error: result.error };
      return { orderId: result.order?.id };
    });
  } catch (error) {
    console.error("[contracts:generate-visit]", error);
    return { error: "Não foi possível gerar a visita. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath("/contratos");
  revalidatePath(`/contratos/${contractId}`);
  revalidatePath("/ordens");
  revalidatePath("/agenda");
  revalidatePath("/");
  return { orderId: outcome.orderId };
}
