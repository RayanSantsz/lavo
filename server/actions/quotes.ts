"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant, readDbForTenant } from "@/server/db/store";
import { resolveQuoteTenantByToken } from "@/server/db/bootstrap";
import { requireActionUser } from "@/server/auth/session";
import { normalizePublicToken } from "@/server/auth/public-token";
import { createRateLimiter, getClientIp } from "@/server/auth/rate-limit";
import { assertCan, can } from "@/domain/permissions";
import { computeQuoteTotals, isQuoteExpired, publicQuoteUrl, travelTotalCents } from "@/domain/quote";
import { quoteSchema, quoteTravelSchema } from "@/lib/schemas";
import { formatDate } from "@/lib/format";
import { recordAudit } from "@/server/services/audit";
import { parseDateOnly } from "@/server/services/dates";
import {
  createWorkOrderFromQuote,
  findActiveOrderForQuote,
  nextQuoteNumber,
} from "@/server/services/work-orders";
import type { Quote, QuoteItem, QuoteTravel, ServiceCategory } from "@/domain/entities";
import { serviceLineForCategory } from "@/domain/services";

export interface QuoteActionState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export interface QuoteItemPayload {
  description: string;
  serviceId?: string;
  category: ServiceCategory;
  line?: "estofados" | "climatizacao";
  equipmentId?: string;
  quantity: number;
  unitPriceCents: number;
}

export interface PublicQuoteState {
  error?: string;
  success?: boolean;
  workOrderNumber?: number;
}

const MAX_PUBLIC_REASON = 300;

/** Link público é bearer token: 30 decisões/min por IP evita martelada e script. */
const publicQuoteLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

async function publicQuoteRateLimited(): Promise<boolean> {
  const store = await headers();
  const ip = getClientIp(store);
  return !publicQuoteLimiter.check(`public-quote:${ip}`).allowed;
}

function readItems(formData: FormData): { items?: unknown; error?: string } {
  const raw = formData.get("items");
  if (typeof raw !== "string" || raw.trim() === "") {
    return { error: "Adicione pelo menos um item ao orçamento." };
  }
  try {
    return { items: JSON.parse(raw) as unknown };
  } catch {
    return { error: "Não foi possível ler os itens do orçamento. Recarregue a página e tente novamente." };
  }
}

function findQuoteByToken(token: unknown) {
  return normalizePublicToken(token);
}

interface TravelParseResult {
  travel?: QuoteTravel | null;
  error?: string;
}

/**
 * Lê o deslocamento do FormData. O cliente informa distância e valor por km;
 * quilometragem faturável e total são sempre recalculados aqui.
 */
function readTravel(formData: FormData): TravelParseResult {
  const raw = formData.get("travel");
  if (typeof raw !== "string" || raw.trim() === "" || raw.trim() === "null") return { travel: null };

  let json: unknown;
  try {
    json = JSON.parse(raw) as unknown;
  } catch {
    return { error: "Não foi possível ler os dados de deslocamento. Revise os campos e tente novamente." };
  }
  if (json === null) return { travel: null };

  const parsed = quoteTravelSchema.safeParse(json);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revise os dados de deslocamento." };
  }

  const totals = travelTotalCents(parsed.data);
  if (totals.totalCents <= 0) return { travel: null };

  return {
    travel: {
      originLabel: parsed.data.originLabel,
      destinationLabel: parsed.data.destinationLabel,
      distanceKm: parsed.data.distanceKm,
      billableKm: totals.billableKm,
      rateCentsPerKm: parsed.data.rateCentsPerKm,
      totalCents: totals.totalCents,
      roundTrip: parsed.data.roundTrip,
    },
  };
}

// ---------------------------------------------------------------------------
// Ações autenticadas
// ---------------------------------------------------------------------------

export async function saveQuoteAction(_prev: QuoteActionState, formData: FormData): Promise<QuoteActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "quotes:write");

  const id = String(formData.get("id") ?? "").trim();
  const intent = String(formData.get("intent") ?? "salvar").trim() === "enviar" ? "enviar" : "salvar";
  if (intent === "enviar" && !can(user.role, "quotes:send")) {
    return { error: "Você não tem permissão para enviar este orçamento ao cliente." };
  }

  const rawItems = readItems(formData);
  if (rawItems.error) return { error: rawItems.error };

  const rawTravel = readTravel(formData);
  if (rawTravel.error) return { error: rawTravel.error };
  const travel = rawTravel.travel ?? undefined;
  const travelCents = travel?.totalCents ?? 0;

  const parsed = quoteSchema.safeParse({
    customerId: String(formData.get("customerId") ?? "").trim(),
    line: String(formData.get("line") ?? "").trim() || undefined,
    siteId: String(formData.get("siteId") ?? "").trim() || undefined,
    validUntil: String(formData.get("validUntil") ?? "").trim(),
    discountCents: String(formData.get("discountCents") ?? "0").trim() || "0",
    notes: String(formData.get("notes") ?? "").trim() || undefined,
    items: rawItems.items,
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  // Validade vale até o fim do dia escolhido.
  const validUntil = parseDateOnly(parsed.data.validUntil, 23);
  if (!validUntil) {
    return { fieldErrors: { validUntil: ["Informe uma data de validade válida."] } };
  }
  if (intent === "enviar" && validUntil.getTime() < Date.now()) {
    return {
      fieldErrors: { validUntil: ["A validade precisa ser hoje ou uma data futura para enviar ao cliente."] },
    };
  }

  const now = new Date().toISOString();
  let outcome: { error?: string; quoteId?: string };

  try {
    outcome = await mutateDbForTenant<{ error?: string; quoteId?: string }>(user.tenantId, (db) => {
      const customer = db.customers.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.customerId && !entry.deletedAt,
      );
      if (!customer) {
        return { error: "Cliente não encontrado. Selecione outro cliente." };
      }
      const site = parsed.data.siteId
        ? db.sites.find(
            (entry) =>
              entry.tenantId === user.tenantId &&
              entry.id === parsed.data.siteId &&
              entry.customerId === customer.id &&
              !entry.deletedAt,
          )
        : undefined;
      if (parsed.data.siteId && !site) {
        return { error: "Local de atendimento não encontrado para este cliente." };
      }
      const equipmentIds = new Set(
        db.equipment
          .filter(
            (entry) =>
              entry.tenantId === user.tenantId && entry.customerId === customer.id && !entry.deletedAt,
          )
          .map((entry) => entry.id),
      );

      const items: QuoteItem[] = parsed.data.items.map((item) => ({
        id: randomUUID(),
        description: item.description,
        // Só aceita serviço do catálogo do próprio tenant.
        serviceId:
          item.serviceId && db.catalog.some((entry) => entry.tenantId === user.tenantId && entry.id === item.serviceId)
            ? item.serviceId
            : undefined,
        line: item.line ?? serviceLineForCategory(item.category),
        category: item.category,
        equipmentId: item.equipmentId && equipmentIds.has(item.equipmentId) ? item.equipmentId : undefined,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
      }));

      const totals = computeQuoteTotals(items, parsed.data.discountCents, travelCents);

      if (id) {
        const existing = db.quotes.find((entry) => entry.tenantId === user.tenantId && entry.id === id);
        if (!existing) return { error: "Orçamento não encontrado." };
        if (existing.status === "aprovado" || existing.status === "recusado") {
          return {
            error: "Orçamento aprovado ou recusado não pode ser editado. Crie um novo orçamento para nova negociação.",
          };
        }
        if (findActiveOrderForQuote(db, user.tenantId, existing.id)) {
          return { error: "Este orçamento já gerou uma ordem de serviço e não pode ser editado." };
        }

        const before = {
          status: existing.status,
          customerId: existing.customerId,
          totalCents: existing.totalCents,
          discountCents: existing.discountCents,
          validUntil: existing.validUntil,
          items: existing.items.length,
          travel: existing.travel ?? null,
        };

        existing.customerId = parsed.data.customerId;
        existing.line = parsed.data.line ?? items[0]?.line;
        existing.siteId = site?.id;
        existing.validUntil = validUntil.toISOString();
        existing.items = items;
        existing.discountCents = totals.discountCents;
        existing.totalCents = totals.totalCents;
        existing.travel = travel;
        existing.notes = parsed.data.notes || undefined;
        existing.updatedAt = now;
        if (intent === "enviar") {
          existing.status = "enviado";
          existing.sentAt = existing.sentAt ?? now;
        }

        recordAudit(
          db,
          {
            tenantId: user.tenantId,
            actorId: user.id,
            action: "quote.updated",
            entity: "Quote",
            entityId: existing.id,
            before,
            after: {
              status: existing.status,
              customerId: existing.customerId,
              totalCents: existing.totalCents,
              discountCents: existing.discountCents,
              validUntil: existing.validUntil,
              items: existing.items.length,
              travel: existing.travel ?? null,
            },
          },
          now,
        );

        if (intent === "enviar" && before.status !== "enviado") {
          recordAudit(
            db,
            {
              tenantId: user.tenantId,
              actorId: user.id,
              action: "quote.sent",
              entity: "Quote",
              entityId: existing.id,
              before: { status: before.status, sentAt: null },
              after: { status: existing.status, sentAt: existing.sentAt },
            },
            now,
          );
        }

        return { quoteId: existing.id };
      }

      const created: Quote = {
        id: `qte_${randomUUID()}`,
        tenantId: user.tenantId,
        number: nextQuoteNumber(db, user.tenantId),
        customerId: parsed.data.customerId,
        line: parsed.data.line ?? items[0]?.line,
        siteId: site?.id,
        status: intent === "enviar" ? "enviado" : "rascunho",
        items,
        discountCents: totals.discountCents,
        totalCents: totals.totalCents,
        validUntil: validUntil.toISOString(),
        notes: parsed.data.notes || undefined,
        travel,
        publicToken: randomBytes(24).toString("base64url"),
        createdAt: now,
        updatedAt: now,
        sentAt: intent === "enviar" ? now : undefined,
        createdBy: user.id,
      };

      db.quotes.push(created);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "quote.created",
          entity: "Quote",
          entityId: created.id,
          after: {
            number: created.number,
            status: created.status,
            totalCents: created.totalCents,
            travelCents,
          },
        },
        now,
      );
      if (intent === "enviar") {
        recordAudit(
          db,
          {
            tenantId: user.tenantId,
            actorId: user.id,
            action: "quote.sent",
            entity: "Quote",
            entityId: created.id,
            after: { status: created.status, sentAt: created.sentAt },
          },
          now,
        );
      }

      return { quoteId: created.id };
    });
  } catch (error) {
    console.error("[quotes:save]", error);
    return { error: "Não foi possível salvar o orçamento. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };
  if (!outcome.quoteId) return { error: "Não foi possível salvar o orçamento." };

  revalidatePath("/orcamentos");
  revalidatePath(`/orcamentos/${outcome.quoteId}`);
  redirect(`/orcamentos/${outcome.quoteId}?salvo=1`);
}

export async function sendQuoteAction(quoteId: string): Promise<{ error?: string; url?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "quotes:send");

  const now = new Date().toISOString();

  const result = await mutateDbForTenant<{ error?: string; url?: string }>(user.tenantId, (db) => {
    const quote = db.quotes.find((entry) => entry.tenantId === user.tenantId && entry.id === quoteId);
    if (!quote) return { error: "Orçamento não encontrado." };

    if (quote.status === "recusado") {
      return { error: "Orçamento recusado não pode ser reenviado. Crie um novo orçamento." };
    }

    if (quote.status === "aprovado") {
      return { url: publicQuoteUrl(quote.publicToken) };
    }

    if (isQuoteExpired(quote)) {
      return {
        error: `A validade deste orçamento venceu em ${formatDate(quote.validUntil)}. Atualize a validade antes de enviar.`,
      };
    }

    const before = { status: quote.status, sentAt: quote.sentAt };
    quote.status = "enviado";
    quote.sentAt = quote.sentAt ?? now;
    quote.updatedAt = now;

    recordAudit(
      db,
      {
        tenantId: user.tenantId,
        actorId: user.id,
        action: "quote.sent",
        entity: "Quote",
        entityId: quote.id,
        before,
        after: { status: quote.status, sentAt: quote.sentAt },
      },
      now,
    );

    return { url: publicQuoteUrl(quote.publicToken) };
  });

  if (result.error) return { error: result.error };

  revalidatePath("/orcamentos");
  revalidatePath(`/orcamentos/${quoteId}`);
  revalidatePath("/");

  return { url: result.url };
}

export async function convertQuoteToOrderAction(
  quoteId: string,
): Promise<{ error?: string; orderId?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "quotes:write");

  const now = new Date().toISOString();

  const result = await mutateDbForTenant<{ error?: string; orderId?: string }>(user.tenantId, (db) => {
    const quote = db.quotes.find((entry) => entry.tenantId === user.tenantId && entry.id === quoteId);
    if (!quote) return { error: "Orçamento não encontrado." };

    // Idempotência: se já existe OS ativa, devolve a mesma em vez de duplicar.
    const existing = findActiveOrderForQuote(db, user.tenantId, quote.id);
    if (existing) return { orderId: existing.id };

    if (quote.status !== "aprovado") {
      return { error: "Aprove o orçamento antes de gerar a ordem de serviço." };
    }

    const customer = db.customers.find(
      (entry) => entry.tenantId === user.tenantId && entry.id === quote.customerId,
    );
    if (!customer) return { error: "Cliente do orçamento não encontrado." };

    const created = createWorkOrderFromQuote({
      db,
      tenantId: user.tenantId,
      quote,
      customer,
      actorId: user.id,
      now,
      source: "convert",
    });

    if (created.error) return { error: created.error };
    return { orderId: created.order?.id };
  });

  if (result.error) return { error: result.error };
  if (!result.orderId) return { error: "Não foi possível gerar a ordem de serviço." };

  revalidatePath("/orcamentos");
  revalidatePath(`/orcamentos/${quoteId}`);
  revalidatePath("/ordens");
  revalidatePath("/");
  revalidatePath("/agenda");

  return { orderId: result.orderId };
}

// ---------------------------------------------------------------------------
// Ações públicas por token (link de aprovação)
// ---------------------------------------------------------------------------

export async function approveQuoteByTokenAction(
  token: string,
  _prev: PublicQuoteState,
  formData: FormData,
): Promise<PublicQuoteState> {
  const cleanToken = findQuoteByToken(token);
  if (!cleanToken) {
    return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
  }
  if (await publicQuoteRateLimited()) {
    return { error: "Muitas tentativas neste link. Aguarde um minuto e tente novamente." };
  }

  const approverName = String(formData.get("name") ?? "").trim();
  if (approverName.length > 80) {
    return { error: "O nome informado é muito longo (máximo 80 caracteres)." };
  }

  const tenantId = await resolveQuoteTenantByToken(cleanToken);
  if (!tenantId) {
    return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
  }

  const snapshot = await readDbForTenant(tenantId);
  const quoteSnapshot = snapshot.quotes.find((entry) => entry.publicToken === cleanToken);
  if (!quoteSnapshot) {
    return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
  }
  if (quoteSnapshot.status === "rascunho") {
    return { error: "Este orçamento ainda não foi enviado para aprovação. Fale com o atendimento." };
  }
  if (quoteSnapshot.status === "recusado") {
    return { error: "Este orçamento já foi recusado. Fale com o atendimento para receber uma nova proposta." };
  }
  if (quoteSnapshot.status !== "aprovado" && isQuoteExpired(quoteSnapshot)) {
    return {
      error: `Este orçamento venceu em ${formatDate(quoteSnapshot.validUntil)}. Fale com o atendimento para receber uma nova proposta.`,
    };
  }

  const now = new Date().toISOString();

  let outcome: PublicQuoteState;
  try {
    outcome = await mutateDbForTenant<PublicQuoteState>(tenantId, (db) => {
      const quote = db.quotes.find((entry) => entry.publicToken === cleanToken);
      if (!quote) return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };

      const existing = findActiveOrderForQuote(db, quote.tenantId, quote.id);
      if (quote.status === "aprovado" && existing) {
        return { success: true, workOrderNumber: existing.number };
      }
      if (quote.status === "recusado") {
        return { error: "Este orçamento já foi recusado. Fale com o atendimento para receber uma nova proposta." };
      }
      if (quote.status === "rascunho") {
        return { error: "Este orçamento ainda não foi enviado para aprovação. Fale com o atendimento." };
      }
      if (isQuoteExpired(quote)) {
        return {
          error: `Este orçamento venceu em ${formatDate(quote.validUntil)}. Fale com o atendimento para receber uma nova proposta.`,
        };
      }

      const customer = db.customers.find(
        (entry) => entry.tenantId === quote.tenantId && entry.id === quote.customerId,
      );
      if (!customer) {
        return { error: "Não encontramos os dados deste orçamento. Fale com o atendimento." };
      }

      // Aprova somente se a OS puder ser criada: se o plano estourou, nada muda.
      const created = createWorkOrderFromQuote({
        db,
        tenantId: quote.tenantId,
        quote,
        customer,
        actorId: "public",
        now,
        source: "public",
        approverName: approverName || undefined,
      });
      if (created.error || !created.order) {
        return { error: created.error ?? "Não foi possível registrar a aprovação. Fale com o atendimento." };
      }

      const before = { status: quote.status, approvedAt: quote.approvedAt };
      quote.status = "aprovado";
      quote.approvedAt = now;
      quote.updatedAt = now;

      recordAudit(
        db,
        {
          tenantId: quote.tenantId,
          actorId: "public",
          action: "quote.approved",
          entity: "Quote",
          entityId: quote.id,
          before,
          after: {
            status: quote.status,
            approvedAt: quote.approvedAt,
            via: "link público",
            approver: approverName || undefined,
            workOrderNumber: created.order.number,
          },
        },
        now,
      );

      return { success: true, workOrderNumber: created.order.number };
    });
  } catch (error) {
    console.error("[quotes:approve-public]", error);
    return { error: "Não foi possível registrar a aprovação agora. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath(`/orcamento/${cleanToken}`);
  revalidatePath("/orcamentos");
  revalidatePath("/ordens");
  revalidatePath("/");

  return outcome;
}

export async function rejectQuoteByTokenAction(
  token: string,
  _prev: PublicQuoteState,
  formData: FormData,
): Promise<PublicQuoteState> {
  const cleanToken = findQuoteByToken(token);
  if (!cleanToken) {
    return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
  }
  if (await publicQuoteRateLimited()) {
    return { error: "Muitas tentativas neste link. Aguarde um minuto e tente novamente." };
  }

  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length > MAX_PUBLIC_REASON) {
    return { error: `O motivo deve ter no máximo ${MAX_PUBLIC_REASON} caracteres.` };
  }

  const tenantId = await resolveQuoteTenantByToken(cleanToken);
  if (!tenantId) {
    return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
  }

  const now = new Date().toISOString();

  let outcome: PublicQuoteState;
  try {
    outcome = await mutateDbForTenant<PublicQuoteState>(tenantId, (db) => {
      const quote = db.quotes.find((entry) => entry.publicToken === cleanToken);
      if (!quote) return { error: "Link inválido. Peça um novo link de aprovação ao atendimento." };
      if (quote.status === "recusado") return { success: true };
      if (quote.status === "aprovado") {
        return { error: "Este orçamento já foi aprovado. Fale com o atendimento para fazer alterações." };
      }
      if (quote.status === "rascunho") {
        return { error: "Este orçamento ainda não foi enviado para aprovação. Fale com o atendimento." };
      }

      const before = { status: quote.status };
      quote.status = "recusado";
      quote.updatedAt = now;

      recordAudit(
        db,
        {
          tenantId: quote.tenantId,
          actorId: "public",
          action: "quote.rejected",
          entity: "Quote",
          entityId: quote.id,
          before,
          after: { status: quote.status, via: "link público", reason: reason || undefined },
        },
        now,
      );

      return { success: true };
    });
  } catch (error) {
    console.error("[quotes:reject-public]", error);
    return { error: "Não foi possível registrar a recusa agora. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath(`/orcamento/${cleanToken}`);
  revalidatePath("/orcamentos");

  return outcome;
}
