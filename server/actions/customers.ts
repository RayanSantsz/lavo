"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant, readDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { customerSchema } from "@/lib/schemas";
import { isValidDocument, normalizePhoneE164 } from "@/lib/validators";
import { onlyDigits } from "@/lib/masks";
import type { Address, Customer, DatabaseShape } from "@/domain/entities";
import { isActiveStatus } from "@/domain/work-order/status";

export interface CustomerFormState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

/** Mantém o local principal sincronizado com o endereço do cliente. */
function syncPrimarySite(db: DatabaseShape, tenantId: string, customer: Customer, now: string) {
  if (!customer.address) return;
  const existing = db.sites.find(
    (site) =>
      site.tenantId === tenantId &&
      site.customerId === customer.id &&
      site.isPrimary &&
      !site.deletedAt,
  );
  if (existing) {
    existing.address = { ...customer.address };
    existing.updatedAt = now;
    return;
  }
  db.sites.push({
    id: `site_${customer.id}`,
    tenantId,
    customerId: customer.id,
    label: "Endereço principal",
    address: { ...customer.address },
    isPrimary: true,
    createdAt: now,
    updatedAt: now,
  });
}

function addressFrom(raw: Record<string, string>): Address | undefined {
  if (!raw.cep && !raw.street) return undefined;
  return {
    cep: raw.cep ?? "",
    street: raw.street ?? "",
    number: raw.number ?? "",
    complement: raw.complement || undefined,
    district: raw.district ?? "",
    city: raw.city ?? "",
    state: raw.state ?? "",
  };
}

export async function saveCustomerAction(_prev: CustomerFormState, formData: FormData): Promise<CustomerFormState> {
  const user = await requireActionUser();
  assertCan(user.role, "customers:write");

  const raw: Record<string, string> = {};
  for (const key of [
    "type",
    "name",
    "phone",
    "email",
    "document",
    "cep",
    "street",
    "number",
    "complement",
    "district",
    "city",
    "state",
    "origin",
    "notes",
  ]) {
    raw[key] = String(formData.get(key) ?? "").trim();
  }

  const parsed = customerSchema.safeParse({
    ...raw,
    // Checkbox só conta como marcado quando envia exatamente "on" (M-13).
    consent: formData.get("consent") === "on" ? "on" : "off",
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  if (raw.document && !isValidDocument(raw.document)) {
    return { fieldErrors: { document: ["Informe um CPF ou CNPJ válido."] } };
  }

  const phone = normalizePhoneE164(raw.phone ?? "");
  const id = String(formData.get("id") ?? "");
  const now = new Date().toISOString();

  try {
    const customerId = await mutateDbForTenant(user.tenantId, (db) => {
      const duplicate = db.customers.find(
        (entry) =>
          entry.tenantId === user.tenantId &&
          !entry.deletedAt &&
          normalizePhoneE164(entry.phone) === phone &&
          entry.id !== id,
      );
      if (duplicate) throw new Error("Já existe um cliente com este telefone.");

      if (id) {
        const existing = db.customers.find((entry) => entry.tenantId === user.tenantId && entry.id === id);
        if (!existing) throw new Error("Cliente não encontrado.");
        const nextAddress = addressFrom(raw);
        const nextEmail = parsed.data.email || undefined;
        const nextDocument = parsed.data.document || undefined;
        const nextOrigin = parsed.data.origin || undefined;
        const nextNotes = parsed.data.notes || undefined;
        const changedFields: string[] = [];
        if (existing.type !== parsed.data.type) changedFields.push("type");
        if (existing.name !== parsed.data.name) changedFields.push("name");
        if (existing.phone !== phone) changedFields.push("phone");
        if ((existing.email ?? "") !== (nextEmail ?? "")) changedFields.push("email");
        if ((existing.document ?? "") !== (nextDocument ?? "")) changedFields.push("document");
        if (JSON.stringify(existing.address ?? null) !== JSON.stringify(nextAddress ?? null)) {
          changedFields.push("address");
        }
        if ((existing.origin ?? "") !== (nextOrigin ?? "")) changedFields.push("origin");
        if ((existing.notes ?? "") !== (nextNotes ?? "")) changedFields.push("notes");

        existing.type = parsed.data.type;
        existing.name = parsed.data.name;
        existing.phone = phone;
        existing.email = nextEmail;
        existing.document = nextDocument;
        existing.address = nextAddress;
        existing.origin = nextOrigin;
        existing.notes = nextNotes;
        existing.updatedAt = now;
        syncPrimarySite(db, user.tenantId, existing, now);

        if (parsed.data.consent === "on") {
          if (!existing.consent.granted) {
            existing.consent = { granted: true, at: now, source: "cadastro" };
            changedFields.push("consent");
          }
        } else if (existing.consent.granted) {
          // Revogação explícita: registra data e origem sem apagar o histórico.
          existing.consent = { granted: false, at: now, source: "revogacao" };
          changedFields.push("consent");
        }

        // M-03: auditoria sem PII — guarda o id e os campos alterados.
        db.auditLogs.push({
          id: randomUUID(),
          tenantId: user.tenantId,
          actorId: user.id,
          action: "customer.updated",
          entity: "Customer",
          entityId: existing.id,
          before: { customerId: existing.id },
          after: { customerId: existing.id, changedFields },
          createdAt: now,
        });
        return existing.id;
      }

      const created: (typeof db.customers)[number] = {
        id: `cus_${randomUUID()}`,
        tenantId: user.tenantId,
        type: parsed.data.type,
        name: parsed.data.name,
        phone,
        email: parsed.data.email || undefined,
        document: parsed.data.document || undefined,
        address: addressFrom(raw),
        consent: {
          granted: parsed.data.consent === "on",
          at: parsed.data.consent === "on" ? now : undefined,
          source: parsed.data.consent === "on" ? "cadastro" : undefined,
        },
        origin: parsed.data.origin || undefined,
        notes: parsed.data.notes || undefined,
        createdAt: now,
        updatedAt: now,
        createdBy: user.id,
      };
      db.customers.push(created);
      syncPrimarySite(db, user.tenantId, created, now);
      db.auditLogs.push({
        id: randomUUID(),
        tenantId: user.tenantId,
        actorId: user.id,
        action: "customer.created",
        entity: "Customer",
        entityId: created.id,
        after: { customerId: created.id, consent: created.consent.granted },
        createdAt: now,
      });
      return created.id;
    });

    revalidatePath("/clientes");
    redirect(`/clientes/${customerId}?criado=1`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("NEXT_REDIRECT")) throw error;
    return { error: error instanceof Error ? error.message : "Não foi possível salvar o cliente." };
  }
}

export async function deleteCustomerAction(customerId: string): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireActionUser();
  assertCan(user.role, "customers:delete");

  const openOrders = await readDbForTenant(user.tenantId).then((db) =>
    db.workOrders.filter(
      (order) =>
        order.tenantId === user.tenantId &&
        order.customerId === customerId &&
        isActiveStatus(order.status),
    ),
  );

  if (openOrders.length > 0) {
    return { error: "Este cliente tem OS em andamento. Finalize ou cancele antes de excluir." };
  }

  await mutateDbForTenant(user.tenantId, (db) => {
    const customer = db.customers.find((entry) => entry.tenantId === user.tenantId && entry.id === customerId);
    if (!customer) throw new Error("Cliente não encontrado.");
    customer.deletedAt = new Date().toISOString();
    customer.updatedAt = customer.deletedAt;
    db.auditLogs.push({
      id: randomUUID(),
      tenantId: user.tenantId,
      actorId: user.id,
      action: "customer.deleted",
      entity: "Customer",
      entityId: customerId,
      createdAt: customer.deletedAt,
    });
  });

  revalidatePath("/clientes");
  return { ok: true as const };
}
