"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { workOrderSchema } from "@/lib/schemas";
import { recordAudit } from "@/server/services/audit";
import { parseDateOnly, parseLocalDateTime } from "@/server/services/dates";
import {
  forceItemsToDelivery,
  nextWorkOrderNumber,
  quotaErrorMessage,
  recalculateMacroStatus,
  workOrderQuota,
} from "@/server/services/work-orders";
import {
  STATUS_CONFIG,
  canCancel,
  canTransition,
  lineForServices,
  nextStageForItem,
  stageSequenceFor,
  type WorkOrderStage,
} from "@/domain/work-order/status";
import { checklistForServices, isChecklistComplete } from "@/domain/checklists";
import { checklistSchema } from "@/lib/schemas";
import { completeVisitForOrder } from "@/server/services/contracts";
import {
  MAX_UPLOAD_BYTES,
  isAllowedImageType,
  saveUploadFile,
  type SavedUpload,
} from "@/server/storage/local";
import type { Photo, PhotoKind, WorkOrder, WorkOrderItem } from "@/domain/entities";

export interface OrderActionState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export interface PhotoActionState {
  error?: string;
  success?: string;
}

const PHOTO_KINDS: PhotoKind[] = ["antes", "depois", "detalhe"];
const MAX_NOTES = 1000;

function readItems(formData: FormData): { items?: unknown; error?: string } {
  const raw = formData.get("items");
  if (typeof raw !== "string" || raw.trim() === "") {
    return { error: "Adicione pelo menos uma peça à ordem de serviço." };
  }
  try {
    return { items: JSON.parse(raw) as unknown };
  } catch {
    return { error: "Não foi possível ler as peças da ordem. Recarregue a página e tente novamente." };
  }
}

// ---------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------

export async function createOrderAction(
  _prev: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:write");

  const rawItems = readItems(formData);
  if (rawItems.error) return { error: rawItems.error };

  const parsed = workOrderSchema.safeParse({
    customerId: String(formData.get("customerId") ?? "").trim(),
    line: String(formData.get("line") ?? "").trim() || undefined,
    siteId: String(formData.get("siteId") ?? "").trim() || undefined,
    deadline: String(formData.get("deadline") ?? "").trim(),
    scheduledAt: String(formData.get("scheduledAt") ?? "").trim() || undefined,
    notes: String(formData.get("notes") ?? "").trim() || undefined,
    items: rawItems.items,
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const deadline = parseDateOnly(parsed.data.deadline, 18);
  if (!deadline) {
    return { fieldErrors: { deadline: ["Informe uma data de prazo válida."] } };
  }

  let scheduledAt: string | undefined;
  if (parsed.data.scheduledAt) {
    const schedule = parseLocalDateTime(parsed.data.scheduledAt);
    if (!schedule) {
      return { fieldErrors: { scheduledAt: ["Informe uma data e hora válidas para o agendamento."] } };
    }
    scheduledAt = schedule.toISOString();
  }

  const now = new Date();
  const nowIso = now.toISOString();

  const requestedLine =
    parsed.data.line ??
    (parsed.data.items.some((item) => lineForServices(item.services, item.line) === "climatizacao")
      ? "climatizacao"
      : "estofados");
  if (parsed.data.items.some((item) => lineForServices(item.services, item.line) !== requestedLine)) {
    return { fieldErrors: { items: ["Uma OS não pode misturar estofados e climatização."] } };
  }

  let outcome: { error?: string; orderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; orderId?: string }>(user.tenantId, (db) => {
      const customer = db.customers.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.customerId && !entry.deletedAt,
      );
      if (!customer) return { error: "Cliente não encontrado. Selecione outro cliente." };

      const site = parsed.data.siteId
        ? db.sites.find(
            (entry) =>
              entry.tenantId === user.tenantId &&
              entry.id === parsed.data.siteId &&
              entry.customerId === customer.id &&
              !entry.deletedAt,
          )
        : undefined;
      if (parsed.data.siteId && !site) return { error: "Local de atendimento não encontrado para este cliente." };

      const equipmentById = new Map(
        db.equipment
          .filter((entry) => entry.tenantId === user.tenantId && entry.customerId === customer.id && !entry.deletedAt)
          .map((entry) => [entry.id, entry]),
      );

      const quota = workOrderQuota(db, user.tenantId, now);
      if (quota.exceeded) return { error: quotaErrorMessage(quota) };

      const items: Array<WorkOrderItem | null> = parsed.data.items.map((item) => {
        const stage: WorkOrderStage = "recebido";
        const equipment = item.equipmentId ? equipmentById.get(item.equipmentId) : undefined;
        if (requestedLine === "climatizacao") {
          if (!item.equipmentId) return null;
          if (!equipment) return null;
        }
        return {
          id: randomUUID(),
          piece: item.piece,
          line: requestedLine,
          services: item.services,
          equipmentId: equipment?.id,
          checklist: requestedLine === "climatizacao" ? checklistForServices(item.services) : undefined,
          stage,
          priceCents: item.priceCents,
          stageHistory: [{ stage, at: nowIso, by: user.id }],
        };
      });
      if (items.some((item) => item === null)) {
        return { error: "Selecione um equipamento válido para cada item de climatização." };
      }
      const validItems = items as WorkOrderItem[];

      const totalCents = validItems.reduce((sum, item) => sum + item.priceCents, 0);

      const order: WorkOrder = {
        id: `os_${randomUUID()}`,
        tenantId: user.tenantId,
        number: nextWorkOrderNumber(db, user.tenantId),
        customerId: parsed.data.customerId,
        line: requestedLine,
        siteId: site?.id,
        status: "orcada",
        items: validItems,
        deadline: deadline.toISOString(),
        scheduledAt,
        address: site?.address
          ? { ...site.address }
          : customer.address
            ? { ...customer.address }
            : undefined,
        totalCents,
        notes: parsed.data.notes || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: user.id,
      };

      db.workOrders.push(order);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.created",
          entity: "WorkOrder",
          entityId: order.id,
          after: { number: order.number, status: order.status, totalCents },
        },
        nowIso,
      );

      return { orderId: order.id };
    });
  } catch (error) {
    console.error("[orders:create]", error);
    return { error: "Não foi possível criar a ordem de serviço. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };
  if (!outcome.orderId) return { error: "Não foi possível criar a ordem de serviço." };

  revalidatePath("/ordens");
  revalidatePath("/agenda");
  revalidatePath("/entregas");
  revalidatePath("/");
  redirect(`/ordens/${outcome.orderId}?criada=1`);
}

// ---------------------------------------------------------------------------
// Transições
// ---------------------------------------------------------------------------

export async function setOrderStatusAction(
  orderId: string,
  status: "aprovada" | "pronta" | "entregue",
): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:transition");

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find((entry) => entry.tenantId === user.tenantId && entry.id === orderId);
      if (!order) return { error: "Ordem de serviço não encontrada." };

      if (user.role === "technician" && order.assigneeId !== user.id) {
        return { error: "Você só pode alterar ordens de serviço atribuídas a você." };
      }

      // Idempotente: repetir a mesma transição não duplica nem quebra.
      if (order.status === status) return { workOrderId: order.id };

      if (!canTransition(order.status, status)) {
        return {
          error: `Não é possível mudar de "${STATUS_CONFIG[order.status].label}" para "${STATUS_CONFIG[status].label}".`,
        };
      }

      const before = { status: order.status, deliveredAt: order.deliveredAt };

      if (status === "pronta") {
        const pendingChecklist = order.items.find(
          (item) => item.checklist && item.checklist.length > 0 && !isChecklistComplete(item.checklist),
        );
        if (pendingChecklist) {
          return {
            error: `Conclua o checklist de "${pendingChecklist.piece}" antes de marcar a OS como pronta.`,
          };
        }
        forceItemsToDelivery(order, user.id, nowIso);
      }
      if (status === "entregue") {
        order.deliveredAt = nowIso;
        completeVisitForOrder(db, order, user.id, nowIso);
      }

      order.status = status;
      order.updatedAt = nowIso;

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.transition",
          entity: "WorkOrder",
          entityId: order.id,
          before,
          after: { status: order.status, deliveredAt: order.deliveredAt },
        },
        nowIso,
      );

      return { workOrderId: order.id };
    });
  } catch (error) {
    console.error("[orders:status]", error);
    return { error: "Não foi possível atualizar o status da ordem. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/ordens");
  revalidatePath(`/ordens/${orderId}`);
  revalidatePath("/agenda");
  revalidatePath("/entregas");
  revalidatePath("/");

  return {};
}

export async function advanceItemStageAction(orderId: string, itemId: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:transition");

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find((entry) => entry.tenantId === user.tenantId && entry.id === orderId);
      if (!order) return { error: "Ordem de serviço não encontrada." };

      if (order.status === "cancelada") return { error: "Ordem cancelada não pode avançar." };
      if (order.status === "entregue") return { error: "Esta ordem já foi entregue." };
      if (order.status === "orcada") {
        return { error: "Aprove a ordem de serviço antes de iniciar a produção." };
      }

      if (user.role === "technician" && order.assigneeId !== user.id) {
        return { error: "Você só pode avançar ordens de serviço atribuídas a você." };
      }

      const item = order.items.find((entry) => entry.id === itemId);
      if (!item) return { error: "Peça não encontrada nesta ordem de serviço." };

      if (user.role === "technician" && item.assigneeId && item.assigneeId !== user.id) {
        return { error: "Esta peça está atribuída a outro responsável." };
      }

      const next = nextStageForItem(item);
      if (!next) {
        return { error: `A peça "${item.piece}" já está na última etapa.` };
      }
      if (next === "entrega" && item.checklist && item.checklist.length > 0 && !isChecklistComplete(item.checklist)) {
        return { error: `Conclua o checklist de "${item.piece}" antes de finalizar o equipamento.` };
      }
      const sequence = stageSequenceFor(item.services, item.line);
      // Nunca regride, mesmo com dado inconsistente (etapa fora do fluxo).
      if (sequence.indexOf(next) <= sequence.indexOf(item.stage)) {
        return {
          error: `Não foi possível avançar "${item.piece}": a etapa atual não pertence ao fluxo dos serviços contratados.`,
        };
      }

      const before = { status: order.status, piece: item.piece, stage: item.stage };

      item.stage = next;
      item.stageHistory.push({ stage: next, at: nowIso, by: user.id });
      if (user.role === "technician" && !item.assigneeId) item.assigneeId = user.id;

      recalculateMacroStatus(order, nowIso);
      order.updatedAt = nowIso;

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.item_stage",
          entity: "WorkOrder",
          entityId: order.id,
          before,
          after: { status: order.status, piece: item.piece, stage: item.stage },
        },
        nowIso,
      );

      return { workOrderId: order.id };
    });
  } catch (error) {
    console.error("[orders:advance-stage]", error);
    return { error: "Não foi possível avançar a etapa da peça. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/ordens");
  revalidatePath(`/ordens/${orderId}`);
  revalidatePath("/agenda");
  revalidatePath("/entregas");
  revalidatePath("/");

  return {};
}

// ---------------------------------------------------------------------------
// Cancelamento
// ---------------------------------------------------------------------------

export async function cancelOrderAction(orderId: string, reason: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:cancel");

  const trimmedReason = reason.trim();
  if (trimmedReason.length < 4) {
    return { error: "Informe o motivo do cancelamento (mínimo de 4 caracteres)." };
  }
  if (trimmedReason.length > 500) {
    return { error: "O motivo do cancelamento deve ter no máximo 500 caracteres." };
  }

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find((entry) => entry.tenantId === user.tenantId && entry.id === orderId);
      if (!order) return { error: "Ordem de serviço não encontrada." };

      if (order.status === "entregue") {
        return { error: "Ordem já entregue não pode ser cancelada. Registre uma devolução." };
      }
      if (order.status === "cancelada") {
        return { error: "Esta ordem de serviço já está cancelada." };
      }
      if (!canCancel(order.status)) {
        return { error: `Ordem em "${STATUS_CONFIG[order.status].label}" não pode mais ser cancelada.` };
      }

      const before = { status: order.status };
      order.status = "cancelada";
      order.canceledAt = nowIso;
      order.cancelReason = trimmedReason;
      order.updatedAt = nowIso;

      const refunded: string[] = [];
      for (const payment of db.payments) {
        if (payment.tenantId !== user.tenantId || payment.workOrderId !== order.id) continue;
        if (payment.status === "estornado") continue;

        const wasPaid = payment.status === "pago";
        payment.status = "estornado";
        if (wasPaid) refunded.push(payment.id);

        recordAudit(
          db,
          {
            tenantId: user.tenantId,
            actorId: user.id,
            action: wasPaid ? "payment.refunded" : "payment.canceled",
            entity: "Payment",
            entityId: payment.id,
            before: { status: wasPaid ? "pago" : "pendente" },
            after: { status: "estornado", workOrderId: order.id, reason: trimmedReason },
          },
          nowIso,
        );
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.canceled",
          entity: "WorkOrder",
          entityId: order.id,
          before,
          after: { status: order.status, reason: trimmedReason, refundedPayments: refunded.length },
        },
        nowIso,
      );

      return { workOrderId: order.id };
    });
  } catch (error) {
    console.error("[orders:cancel]", error);
    return { error: "Não foi possível cancelar a ordem de serviço. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/ordens");
  revalidatePath(`/ordens/${orderId}`);
  revalidatePath("/agenda");
  revalidatePath("/entregas");
  revalidatePath("/financeiro");
  revalidatePath("/");

  return {};
}

// ---------------------------------------------------------------------------
// Fotos e observações
// ---------------------------------------------------------------------------

export async function uploadPhotoAction(
  _prev: PhotoActionState,
  formData: FormData,
): Promise<PhotoActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:write");

  const workOrderId = String(formData.get("workOrderId") ?? "").trim();
  if (!workOrderId) return { error: "Selecione a ordem de serviço da foto." };

  const kindRaw = String(formData.get("kind") ?? "").trim();
  const kind = PHOTO_KINDS.find((entry) => entry === kindRaw);
  if (!kind) return { error: "Escolha o tipo da foto: antes, depois ou detalhe." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecione uma imagem para enviar." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "A foto deve ter no máximo 8 MB." };
  }
  const upload = file;

  // Alguns navegadores enviam "image/jpg"; normaliza para o tipo canônico.
  const contentType = upload.type === "image/jpg" ? "image/jpeg" : upload.type;
  if (!isAllowedImageType(contentType)) {
    return { error: "Envie uma imagem JPG, PNG ou WebP." };
  }

  const bytes = new Uint8Array(await upload.arrayBuffer());
  const nowIso = new Date().toISOString();

  let outcome: { error?: string; success?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; success?: string }>(user.tenantId, async (db) => {
      const order = db.workOrders.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === workOrderId,
      );
      if (!order) return { error: "Ordem de serviço não encontrada." };
      if (order.status === "cancelada") {
        return { error: "Não é possível anexar fotos a uma ordem cancelada." };
      }

      let saved: SavedUpload | null = null;
      try {
        saved = await saveUploadFile({
          tenantId: user.tenantId,
          contentType,
          data: bytes,
          originalName: upload.name,
        });
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : "Não foi possível gravar a imagem.",
        };
      }
      if (!saved) return { error: "Não foi possível gravar a imagem." };

      const photo: Photo = {
        id: `pho_${randomUUID()}`,
        tenantId: user.tenantId,
        workOrderId: order.id,
        kind,
        key: saved.key,
        contentType: saved.contentType,
        size: saved.size,
        createdAt: nowIso,
        createdBy: user.id,
      };

      db.photos.push(photo);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "photo.uploaded",
          entity: "WorkOrder",
          entityId: order.id,
          after: { photoId: photo.id, kind, size: photo.size },
        },
        nowIso,
      );

      return { success: "Foto anexada à ordem de serviço." };
    });
  } catch (error) {
    console.error("[orders:upload-photo]", error);
    return { error: "Não foi possível enviar a foto. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath(`/ordens/${workOrderId}`);
  revalidatePath("/ordens");
  revalidatePath("/clientes");

  return { success: outcome.success ?? "Foto anexada." };
}

export async function updateOrderNotesAction(orderId: string, notes: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:write");

  const trimmed = notes.trim();
  if (trimmed.length > MAX_NOTES) {
    return { error: `As observações devem ter no máximo ${MAX_NOTES} caracteres.` };
  }

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find((entry) => entry.tenantId === user.tenantId && entry.id === orderId);
      if (!order) return { error: "Ordem de serviço não encontrada." };

      const before = { internalNotes: order.internalNotes };
      order.internalNotes = trimmed || undefined;
      order.updatedAt = nowIso;

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.notes_updated",
          entity: "WorkOrder",
          entityId: order.id,
          before,
          after: { internalNotes: order.internalNotes },
        },
        nowIso,
      );

      return { workOrderId: order.id };
    });
  } catch (error) {
    console.error("[orders:notes]", error);
    return { error: "Não foi possível salvar as observações. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath(`/ordens/${orderId}`);
  revalidatePath("/ordens");

  return {};
}

export async function saveChecklistAction(
  orderId: string,
  itemId: string,
  input: unknown,
): Promise<{ error?: string; success?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "orders:transition");

  const parsed = checklistSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Checklist inválido." };
  }

  const nowIso = new Date().toISOString();
  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find((entry) => entry.tenantId === user.tenantId && entry.id === orderId);
      if (!order) return { error: "Ordem de serviço não encontrada." };
      if (order.status === "cancelada") return { error: "Ordem cancelada não pode ser editada." };
      if (user.role === "technician" && order.assigneeId !== user.id) {
        return { error: "Você só pode editar checklists de ordens atribuídas a você." };
      }
      const item = order.items.find((entry) => entry.id === itemId);
      if (!item) return { error: "Item não encontrado nesta ordem." };
      if (!item.checklist || item.checklist.length === 0) return { error: "Checklist técnico não gerado para este item." };

      const before = { checklist: item.checklist?.length ?? 0 };
      item.checklist = parsed.data.checklist;
      item.measurements = parsed.data.measurements
        ? Object.fromEntries(Object.entries(parsed.data.measurements).filter(([, value]) => value))
        : item.measurements;
      order.updatedAt = nowIso;

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "work_order.checklist_saved",
          entity: "WorkOrder",
          entityId: order.id,
          before,
          after: {
            itemId: item.id,
            done: item.checklist.filter((entry) => entry.done).length,
            total: item.checklist.length,
          },
        },
        nowIso,
      );
      return {};
    });
  } catch (error) {
    console.error("[orders:checklist]", error);
    return { error: "Não foi possível salvar o checklist. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath(`/ordens/${orderId}`);
  revalidatePath("/ordens");
  revalidatePath("/");
  return { success: "Checklist salvo." };
}


