"use server";

import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { formatTime } from "@/lib/format";
import { workOrderNumberLabel } from "@/domain/quote";
import { recordAudit } from "@/server/services/audit";
import { parseLocalDateTime } from "@/server/services/dates";

const MIN_DURATION_MS = 15 * 60_000;
const DEFAULT_DURATION_MS = 60 * 60_000;

/**
 * Reagenda um compromisso mantendo a duração original e recusando choque de
 * horário com outro compromisso do mesmo responsável.
 */
export async function rescheduleAppointmentAction(
  appointmentId: string,
  newStartISO: string,
): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "schedule:write");

  const newStart = parseLocalDateTime(newStartISO);
  if (!newStart) {
    return { error: "Informe uma data e hora válidas para reagendar." };
  }

  const nowIso = new Date().toISOString();
  const startMs = newStart.getTime();

  let outcome: { error?: string; appointmentId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; appointmentId?: string }>(user.tenantId, (db) => {
      const appointment = db.appointments.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === appointmentId,
      );
      if (!appointment) return { error: "Compromisso não encontrado." };

      const order = db.workOrders.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === appointment.workOrderId,
      );
      if (order && (order.status === "entregue" || order.status === "cancelada")) {
        return { error: "Ordem de serviço entregue ou cancelada não pode ser reagendada." };
      }

      const currentStart = new Date(appointment.startsAt).getTime();
      const currentEnd = new Date(appointment.endsAt).getTime();
      const rawDuration = currentEnd - currentStart;
      const duration = Number.isFinite(rawDuration)
        ? Math.max(MIN_DURATION_MS, rawDuration)
        : DEFAULT_DURATION_MS;
      const endMs = startMs + duration;

      if (appointment.assigneeId) {
        const conflict = db.appointments.find((other) => {
          if (other.tenantId !== user.tenantId) return false;
          if (other.id === appointment.id) return false;
          if (other.assigneeId !== appointment.assigneeId) return false;
          const otherStart = new Date(other.startsAt).getTime();
          const otherEnd = new Date(other.endsAt).getTime();
          if (!Number.isFinite(otherStart) || !Number.isFinite(otherEnd)) return false;
          return otherStart < endMs && otherEnd > startMs;
        });

        if (conflict) {
          const conflictOrder = db.workOrders.find(
            (entry) => entry.tenantId === user.tenantId && entry.id === conflict.workOrderId,
          );
          const assigneeName = db.users.find((entry) => entry.id === conflict.assigneeId)?.name;
          const reference = conflictOrder ? ` na ${workOrderNumberLabel(conflictOrder.number)}` : "";
          const window = `das ${formatTime(conflict.startsAt)} às ${formatTime(conflict.endsAt)}`;
          return {
            error: `Conflito de agenda: ${assigneeName ?? "o responsável"} já tem compromisso ${window}${reference}. Escolha outro horário.`,
          };
        }
      }

      const before = { startsAt: appointment.startsAt, endsAt: appointment.endsAt };
      appointment.startsAt = new Date(startMs).toISOString();
      appointment.endsAt = new Date(endMs).toISOString();

      // Mantém o espelho de agendamento da OS em sincronia (usado no detalhe).
      if (order && appointment.type === "servico") {
        order.scheduledAt = appointment.startsAt;
        order.updatedAt = nowIso;
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "appointment.rescheduled",
          entity: "Appointment",
          entityId: appointment.id,
          before,
          after: { startsAt: appointment.startsAt, endsAt: appointment.endsAt },
        },
        nowIso,
      );

      return { appointmentId: appointment.id };
    });
  } catch (error) {
    console.error("[schedule:reschedule]", error);
    return { error: "Não foi possível reagendar. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/agenda");
  revalidatePath("/entregas");
  revalidatePath("/ordens");
  revalidatePath("/");

  return {};
}
