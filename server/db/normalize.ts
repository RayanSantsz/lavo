import type { DatabaseShape } from "@/domain/entities";

/**
 * Compatibilidade com bancos da fase anterior (sem equipamentos/contratos).
 * Também garante que todo cliente com endereço tenha um local principal.
 *
 * É determinístico: rodar duas vezes no mesmo documento produz o mesmo
 * resultado. Os dois lados do diff (espelho e saída do mutator) passam por
 * aqui, então a normalização não aparece como alteração espúria.
 */
export function normalizeDb(db: DatabaseShape): DatabaseShape {
  db.sites ??= [];
  db.equipment ??= [];
  db.maintenanceContracts ??= [];
  db.maintenanceContractEquipment ??= [];
  db.maintenanceVisits ??= [];
  db.contractInvoices ??= [];

  for (const tenant of db.tenants) {
    tenant.segments ??= ["estofados"];
    tenant.onboardingCompleted ??= true;
  }

  for (const customer of db.customers) {
    if (!customer.address) continue;
    const existing = db.sites.find(
      (site) =>
        site.tenantId === customer.tenantId &&
        site.customerId === customer.id &&
        site.isPrimary &&
        !site.deletedAt,
    );
    if (existing) continue;
    const duplicateId = db.sites.some((site) => site.id === `site_${customer.id}`);
    db.sites.push({
      id: duplicateId ? `site_${customer.id}_${db.sites.length}` : `site_${customer.id}`,
      tenantId: customer.tenantId,
      customerId: customer.id,
      label: "Endereço principal",
      address: { ...customer.address },
      isPrimary: true,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    });
  }

  return db;
}
