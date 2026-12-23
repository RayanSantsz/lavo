"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { catalogItemSchema, inviteUserSchema, tenantSettingsSchema } from "@/lib/schemas";
import { hashPassword } from "@/server/auth/password";
import { normalizePhoneE164 } from "@/lib/validators";
import { formatDocument, onlyDigits } from "@/lib/masks";
import { planFor } from "@/domain/plans";
import { serviceLineForCategory } from "@/domain/services";
import { AC_CATALOG_TEMPLATE, catalogTemplateFor } from "@/domain/catalog-templates";
import { recordAudit } from "@/server/services/audit";
import type { PlanCode, ServiceCatalogItem, ServiceLine, User } from "@/domain/entities";

export interface SettingsActionState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  ok?: boolean;
}

export async function updateTenantAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "settings:write");

  const parsed = tenantSettingsSchema.safeParse({
    name: String(formData.get("name") ?? "").trim(),
    document: String(formData.get("document") ?? "").trim() || undefined,
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const documentDigits = parsed.data.document ? onlyDigits(parsed.data.document) : "";
  const document = documentDigits ? formatDocument(documentDigits) : "";
  const phone = normalizePhoneE164(parsed.data.phone);
  const nowIso = new Date().toISOString();

  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      if (!tenant) return { error: "Empresa não encontrada." };

      const before = {
        name: tenant.name,
        phone: tenant.phone,
        email: tenant.email,
        documentChanged: tenant.document !== document,
      };

      tenant.name = parsed.data.name;
      tenant.document = document;
      tenant.phone = phone;
      tenant.email = parsed.data.email.toLowerCase();

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "tenant.updated",
          entity: "Tenant",
          entityId: tenant.id,
          before,
          after: {
            name: tenant.name,
            phone: tenant.phone,
            email: tenant.email,
            documentChanged: before.documentChanged,
          },
        },
        nowIso,
      );

      return {};
    });
  } catch (error) {
    console.error("[settings:tenant]", error);
    return { error: "Não foi possível salvar os dados da empresa. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/configuracoes");
  revalidatePath("/");

  return { ok: true };
}

export async function createCatalogItemAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "settings:write");

  const parsed = catalogItemSchema.safeParse({
    name: String(formData.get("name") ?? "").trim(),
    category: String(formData.get("category") ?? "").trim(),
    basePriceCents: String(formData.get("basePriceCents") ?? "").trim(),
    unit: String(formData.get("unit") ?? "").trim(),
    estimatedMinutes: String(formData.get("estimatedMinutes") ?? "").trim(),
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; itemId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; itemId?: string }>(user.tenantId, (db) => {
      const duplicated = db.catalog.find(
        (entry) =>
          entry.tenantId === user.tenantId &&
          entry.active &&
          entry.name.toLowerCase() === parsed.data.name.toLowerCase(),
      );
      if (duplicated) return { error: "Já existe um serviço ativo com este nome." };

      const created: ServiceCatalogItem = {
        id: `svc_${randomUUID()}`,
        tenantId: user.tenantId,
        name: parsed.data.name,
        line: parsed.data.line ?? serviceLineForCategory(parsed.data.category),
        category: parsed.data.category,
        basePriceCents: parsed.data.basePriceCents,
        unit: parsed.data.unit,
        estimatedMinutes: parsed.data.estimatedMinutes,
        active: true,
        createdAt: nowIso,
      };

      db.catalog.push(created);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "catalog.created",
          entity: "ServiceCatalogItem",
          entityId: created.id,
          after: {
            name: created.name,
            category: created.category,
            basePriceCents: created.basePriceCents,
          },
        },
        nowIso,
      );

      return { itemId: created.id };
    });
  } catch (error) {
    console.error("[settings:catalog]", error);
    return { error: "Não foi possível criar o serviço. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/configuracoes");
  revalidatePath("/orcamentos/novo");

  return { ok: true };
}

export async function inviteUserAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "users:write");

  const parsed = inviteUserSchema.safeParse({
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    role: String(formData.get("role") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const email = parsed.data.email.toLowerCase();
  const nowIso = new Date().toISOString();

  let outcome: { error?: string; userId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; userId?: string }>(user.tenantId, (db) => {
      // Só o proprietário cria outro proprietário (evita escalada de privilégio).
      if (parsed.data.role === "owner" && user.role !== "owner") {
        return { error: "Apenas o proprietário pode convidar outro proprietário." };
      }

      // O login procura por e-mail no banco inteiro: e-mail precisa ser único global.
      const duplicated = db.users.find((entry) => entry.email.toLowerCase() === email);
      if (duplicated) return { error: "Já existe um usuário com este e-mail." };

      const subscription = db.subscriptions.find((entry) => entry.tenantId === user.tenantId);
      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      const plan = planFor(subscription?.plan ?? tenant?.plan ?? "essencial");
      const activeUsers = db.users.filter(
        (entry) => entry.tenantId === user.tenantId && entry.active,
      ).length;
      if (activeUsers >= plan.limits.users) {
        return {
          error: `O plano ${plan.name} permite ${plan.limits.users} usuários ativos. Faça upgrade em Assinatura para convidar mais pessoas.`,
        };
      }

      // Senha temporária aleatória: o MVP não envia e-mail; o dono define o acesso depois.
      const temporaryPassword = randomBytes(18).toString("base64url");
      const created: User = {
        id: `usr_${randomUUID()}`,
        tenantId: user.tenantId,
        name: parsed.data.name,
        email,
        role: parsed.data.role,
        phone: parsed.data.phone ? normalizePhoneE164(parsed.data.phone) : undefined,
        passwordHash: hashPassword(temporaryPassword),
        active: true,
        createdAt: nowIso,
      };

      db.users.push(created);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "user.invited",
          entity: "User",
          entityId: created.id,
          after: { role: created.role, active: created.active },
        },
        nowIso,
      );

      return { userId: created.id };
    });
  } catch (error) {
    console.error("[settings:invite]", error instanceof Error ? error.message : "erro desconhecido");
    return { error: "Não foi possível criar o usuário. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/configuracoes");
  revalidatePath("/assinatura");

  return { ok: true };
}

export async function changePlanAction(
  planCode: "essencial" | "profissional" | "escala",
): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "billing:write");

  const target: PlanCode | null =
    planCode === "essencial" || planCode === "profissional" || planCode === "escala" ? planCode : null;
  if (!target) return { error: "Plano inválido." };

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; plan?: PlanCode };
  try {
    outcome = await mutateDbForTenant<{ error?: string; plan?: PlanCode }>(user.tenantId, (db) => {
      const subscription = db.subscriptions.find((entry) => entry.tenantId === user.tenantId);
      if (!subscription) return { error: "Assinatura não encontrada." };
      if (subscription.plan === target) return { plan: subscription.plan };

      const before = { plan: subscription.plan };
      subscription.plan = target;

      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      if (tenant) {
        tenant.plan = target;
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "subscription.plan_changed",
          entity: "Subscription",
          entityId: subscription.id,
          before,
          after: { plan: subscription.plan },
        },
        nowIso,
      );

      return { plan: subscription.plan };
    });
  } catch (error) {
    console.error("[settings:change-plan]", error);
    return { error: "Não foi possível trocar o plano. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/assinatura");
  revalidatePath("/configuracoes");
  revalidatePath("/");

  return {};
}

export async function updateSegmentsAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "settings:write");

  const allowed: ServiceLine[] = ["estofados", "climatizacao"];
  const segments = formData
    .getAll("segments")
    .map(String)
    .filter((value): value is ServiceLine => allowed.includes(value as ServiceLine));
  if (segments.length === 0) {
    return { error: "Habilite pelo menos uma linha de serviço." };
  }

  const nowIso = new Date().toISOString();
  let outcome: { error?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string }>(user.tenantId, (db) => {
      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      if (!tenant) return { error: "Empresa não encontrada." };
      const before = { segments: tenant.segments ?? ["estofados"] };
      tenant.segments = segments;
      tenant.onboardingCompleted = true;

      const existingNames = new Set(
        db.catalog
          .filter((entry) => entry.tenantId === user.tenantId)
          .map((entry) => entry.name.toLowerCase()),
      );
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
          createdAt: nowIso,
        });
        existingNames.add(template.name.toLowerCase());
      }

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "tenant.segments_updated",
          entity: "Tenant",
          entityId: tenant.id,
          before,
          after: { segments },
        },
        nowIso,
      );
      return {};
    });
  } catch (error) {
    console.error("[settings:segments]", error);
    return { error: "Não foi possível salvar as linhas de serviço." };
  }

  if (outcome.error) return { error: outcome.error };
  revalidatePath("/configuracoes");
  revalidatePath("/");
  revalidatePath("/equipamentos");
  revalidatePath("/contratos");
  return { ok: true };
}

export async function addAcCatalogTemplateAction(): Promise<{ error?: string; added?: number }> {
  const user = await requireActionUser();
  assertCan(user.role, "settings:write");
  const nowIso = new Date().toISOString();
  let outcome: { error?: string; added?: number };
  try {
    outcome = await mutateDbForTenant<{ error?: string; added?: number }>(user.tenantId, (db) => {
      const existing = new Set(
        db.catalog
          .filter((entry) => entry.tenantId === user.tenantId)
          .map((entry) => entry.name.toLowerCase()),
      );
      let added = 0;
      for (const template of AC_CATALOG_TEMPLATE) {
        if (existing.has(template.name.toLowerCase())) continue;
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
          createdAt: nowIso,
        });
        added += 1;
      }
      const tenant = db.tenants.find((entry) => entry.id === user.tenantId);
      if (tenant && !tenant.segments?.includes("climatizacao")) {
        tenant.segments = [...(tenant.segments ?? ["estofados"]), "climatizacao"];
      }
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "catalog.ac_template",
          entity: "ServiceCatalogItem",
          entityId: user.tenantId,
          after: { added },
        },
        nowIso,
      );
      return { added };
    });
  } catch (error) {
    console.error("[settings:ac-template]", error);
    return { error: "Não foi possível adicionar o catálogo de climatização." };
  }
  if (outcome.error) return { error: outcome.error };
  revalidatePath("/configuracoes");
  revalidatePath("/orcamentos/novo");
  revalidatePath("/ordens/nova");
  return { added: outcome.added };
}

