"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ServiceLine } from "@/domain/entities";
import { catalogTemplateFor } from "@/domain/catalog-templates";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { mutateDbForTenant } from "@/server/db/store";
import { recordAudit } from "@/server/services/audit";

export interface OnboardingState {
  error?: string;
}

const segmentSchema = z.enum(["estofados", "climatizacao", "ambos"]);

export async function completeOnboardingAction(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const user = await requireActionUser();
  assertCan(user.role, "settings:write");
  const parsed = segmentSchema.safeParse(String(formData.get("segment") ?? ""));
  if (!parsed.success) {
    return { error: "Escolha como sua empresa trabalha para continuar." };
  }

  const segments: ServiceLine[] =
    parsed.data === "ambos" ? ["estofados", "climatizacao"] : [parsed.data];
  const now = new Date().toISOString();

  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      if (!tenant) return { error: "Empresa não encontrada." };
      if (tenant.onboardingCompleted) {
        return { error: "A configuração inicial desta empresa já foi concluída." };
      }

      const before = {
        segments: tenant.segments ?? [],
        onboardingCompleted: tenant.onboardingCompleted ?? false,
      };
      tenant.segments = segments;
      tenant.onboardingCompleted = true;

      const existingNames = new Set(
        db.catalog
          .filter((entry) => entry.tenantId === user.tenantId)
          .map((entry) => entry.name.toLowerCase()),
      );
      let added = 0;
      for (const template of catalogTemplateFor(segments)) {
        if (existingNames.has(template.name.toLowerCase())) continue;
        db.catalog.push({
          id: `svc_${randomUUID()}`,
          tenantId: user.tenantId,
          line: template.line,
          name: template.name,
          category: template.category,
          basePriceCents: template.basePriceCents,
          unit: template.unit,
          estimatedMinutes: template.estimatedMinutes,
          active: true,
          createdAt: now,
        });
        existingNames.add(template.name.toLowerCase());
        added += 1;
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "tenant.onboarding_completed",
          entity: "Tenant",
          entityId: tenant.id,
          before,
          after: { segments, onboardingCompleted: true, catalogAdded: added },
        },
        now,
      );
      return {};
    });
  } catch (error) {
    console.error("[onboarding:complete]", error);
    return { error: "Não foi possível concluir o onboarding. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/");
  revalidatePath("/configuracoes");
  revalidatePath("/orcamentos/novo");
  revalidatePath("/ordens/nova");
  revalidatePath("/equipamentos");
  revalidatePath("/contratos");
  redirect("/?bem-vindo=1");
}
