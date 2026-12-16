"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertCan } from "@/domain/permissions";
import type { Equipment } from "@/domain/entities";
import { equipmentSchema } from "@/lib/schemas";
import { planFor } from "@/domain/plans";
import { requireActionUser } from "@/server/auth/session";
import { mutateDbForTenant } from "@/server/db/store";
import { recordAudit } from "@/server/services/audit";
import { parseDateOnly } from "@/server/services/dates";

export interface EquipmentActionState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: string;
}

function readForm(formData: FormData) {
  return {
    customerId: String(formData.get("customerId") ?? "").trim(),
    siteId: String(formData.get("siteId") ?? "").trim(),
    type: String(formData.get("type") ?? "split_hi_wall"),
    brand: String(formData.get("brand") ?? "").trim(),
    model: String(formData.get("model") ?? "").trim(),
    serial: String(formData.get("serial") ?? "").trim() || undefined,
    btu: String(formData.get("btu") ?? ""),
    voltage: String(formData.get("voltage") ?? "").trim() || undefined,
    environment: String(formData.get("environment") ?? "").trim() || undefined,
    indoorUnit: String(formData.get("indoorUnit") ?? "").trim() || undefined,
    outdoorUnit: String(formData.get("outdoorUnit") ?? "").trim() || undefined,
    installedAt: String(formData.get("installedAt") ?? "").trim() || undefined,
    warrantyUntil: String(formData.get("warrantyUntil") ?? "").trim() || undefined,
    status: String(formData.get("status") ?? "ativo"),
    tag: String(formData.get("tag") ?? "").trim() || undefined,
    notes: String(formData.get("notes") ?? "").trim() || undefined,
  };
}

export async function createEquipmentAction(
  _prev: EquipmentActionState,
  formData: FormData,
): Promise<EquipmentActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "equipment:write");

  const parsed = equipmentSchema.safeParse(readForm(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const installedAt = parsed.data.installedAt ? parseDateOnly(parsed.data.installedAt, 12) : undefined;
  if (parsed.data.installedAt && !installedAt) {
    return { fieldErrors: { installedAt: ["Informe uma data de instalação válida."] } };
  }
  const warrantyUntil = parsed.data.warrantyUntil ? parseDateOnly(parsed.data.warrantyUntil, 12) : undefined;
  if (parsed.data.warrantyUntil && !warrantyUntil) {
    return { fieldErrors: { warrantyUntil: ["Informe uma data de garantia válida."] } };
  }

  const now = new Date().toISOString();
  let outcome: { error?: string; equipmentId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; equipmentId?: string }>(user.tenantId, (db) => {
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
      if (!site) return { error: "Local de atendimento não encontrado para este cliente." };

      const plan = planFor(
        db.subscriptions.find((entry) => entry.tenantId === user.tenantId)?.plan ??
          db.tenants.find((entry) => entry.id === user.tenantId)?.plan ??
          "essencial",
      );
      const used = db.equipment.filter((entry) => entry.tenantId === user.tenantId && !entry.deletedAt).length;
      if (used >= plan.limits.equipment) {
        return { error: `O plano ${plan.name} permite ${plan.limits.equipment} equipamentos. Faça upgrade em Assinatura para continuar.` };
      }

      const equipment: Equipment = {
        id: `eqp_${randomUUID()}`,
        tenantId: user.tenantId,
        customerId: customer.id,
        siteId: site.id,
        type: parsed.data.type,
        brand: parsed.data.brand,
        model: parsed.data.model,
        serial: parsed.data.serial,
        btu: parsed.data.btu,
        voltage: parsed.data.voltage,
        environment: parsed.data.environment,
        indoorUnit: parsed.data.indoorUnit,
        outdoorUnit: parsed.data.outdoorUnit,
        installedAt: installedAt?.toISOString(),
        warrantyUntil: warrantyUntil?.toISOString(),
        status: parsed.data.status,
        notes: parsed.data.notes,
        tag: parsed.data.tag,
        createdAt: now,
        updatedAt: now,
        createdBy: user.id,
      };
      db.equipment.push(equipment);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "equipment.created",
          entity: "Equipment",
          entityId: equipment.id,
          after: { brand: equipment.brand, model: equipment.model, customerId: equipment.customerId },
        },
        now,
      );
      return { equipmentId: equipment.id };
    });
  } catch (error) {
    console.error("[equipment:create]", error);
    return { error: "Não foi possível cadastrar o equipamento. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };
  if (!outcome.equipmentId) return { error: "Não foi possível cadastrar o equipamento." };

  revalidatePath("/equipamentos");
  revalidatePath(`/clientes/${parsed.data.customerId}`);
  redirect(`/equipamentos/${outcome.equipmentId}?criado=1`);
}

export async function updateEquipmentAction(
  equipmentId: string,
  _prev: EquipmentActionState,
  formData: FormData,
): Promise<EquipmentActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "equipment:write");

  const parsed = equipmentSchema.safeParse(readForm(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const installedAt = parsed.data.installedAt ? parseDateOnly(parsed.data.installedAt, 12) : undefined;
  if (parsed.data.installedAt && !installedAt) {
    return { fieldErrors: { installedAt: ["Informe uma data de instalação válida."] } };
  }
  const warrantyUntil = parsed.data.warrantyUntil ? parseDateOnly(parsed.data.warrantyUntil, 12) : undefined;
  if (parsed.data.warrantyUntil && !warrantyUntil) {
    return { fieldErrors: { warrantyUntil: ["Informe uma data de garantia válida."] } };
  }

  const now = new Date().toISOString();
  let outcome: { error?: string; success?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; success?: string }>(user.tenantId, (db) => {
      const equipment = db.equipment.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === equipmentId && !entry.deletedAt,
      );
      if (!equipment) return { error: "Equipamento não encontrado." };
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
      if (!site) return { error: "Local de atendimento não encontrado para este cliente." };

      const before = { brand: equipment.brand, model: equipment.model, status: equipment.status };
      equipment.customerId = customer.id;
      equipment.siteId = site.id;
      equipment.type = parsed.data.type;
      equipment.brand = parsed.data.brand;
      equipment.model = parsed.data.model;
      equipment.serial = parsed.data.serial;
      equipment.btu = parsed.data.btu;
      equipment.voltage = parsed.data.voltage;
      equipment.environment = parsed.data.environment;
      equipment.indoorUnit = parsed.data.indoorUnit;
      equipment.outdoorUnit = parsed.data.outdoorUnit;
      equipment.installedAt = installedAt?.toISOString();
      equipment.warrantyUntil = warrantyUntil?.toISOString();
      equipment.status = parsed.data.status;
      equipment.tag = parsed.data.tag;
      equipment.notes = parsed.data.notes;
      equipment.updatedAt = now;
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "equipment.updated",
          entity: "Equipment",
          entityId: equipment.id,
          before,
          after: { brand: equipment.brand, model: equipment.model, status: equipment.status },
        },
        now,
      );
      return { success: "Equipamento atualizado." };
    });
  } catch (error) {
    console.error("[equipment:update]", error);
    return { error: "Não foi possível atualizar o equipamento. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath("/equipamentos");
  revalidatePath(`/equipamentos/${equipmentId}`);
  revalidatePath(`/clientes/${parsed.data.customerId}`);
  return { success: outcome.success };
}

export async function archiveEquipmentAction(equipmentId: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "equipment:delete");

  const now = new Date().toISOString();
  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const equipment = db.equipment.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === equipmentId && !entry.deletedAt,
      );
      if (!equipment) return { error: "Equipamento não encontrado." };
      const activeLink = db.maintenanceContractEquipment.find(
        (link) =>
          link.tenantId === user.tenantId &&
          link.equipmentId === equipment.id &&
          db.maintenanceContracts.some(
            (contract) => contract.id === link.contractId && contract.status === "ativa" && !contract.deletedAt,
          ),
      );
      if (activeLink) return { error: "Remova o equipamento do contrato ativo antes de arquivá-lo." };

      equipment.deletedAt = now;
      equipment.status = "inativo";
      equipment.updatedAt = now;
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "equipment.archived",
          entity: "Equipment",
          entityId: equipment.id,
          before: { status: equipment.status },
          after: { deletedAt: now },
        },
        now,
      );
      return {};
    });
  } catch (error) {
    console.error("[equipment:archive]", error);
    return { error: "Não foi possível arquivar o equipamento." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath("/equipamentos");
  revalidatePath(`/equipamentos/${equipmentId}`);
  return {};
}
