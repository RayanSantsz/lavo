import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getMaintenanceContractDetail } from "@/server/data/queries";
import { FREQUENCY_LABEL, VISIT_STATUS_LABEL, EQUIPMENT_TYPE_LABEL } from "@/domain/contracts";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Relatório PMOC" };

export default async function PmocPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getMaintenanceContractDetail(user.tenantId, id);
  if (!detail || !detail.contract.pmocEnabled) notFound();
  const { contract, customer, site, equipment, visits } = detail;

  return (
    <main className="mx-auto max-w-4xl bg-white p-8 text-black print:p-0">
      <header className="border-b border-black/20 pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-black/60">Plano de manutenção preventiva</p>
        <h1 className="mt-2 text-3xl font-extrabold">Contrato {contract.code} — PMOC</h1>
        <p className="mt-1 text-sm">{customer.name} · {site?.label ?? "Local principal"}</p>
        <p className="text-sm">{site ? `${site.address.street}, ${site.address.number} — ${site.address.district}, ${site.address.city}/${site.address.state}` : "Endereço não informado"}</p>
      </header>

      <section className="mt-6 grid grid-cols-2 gap-4 text-sm">
        <div>
          <h2 className="font-bold">Responsável técnico</h2>
          <p>{contract.technicalResponsibleName ?? "Não informado"}</p>
          <p>{contract.technicalResponsibleDocument ?? "Registro não informado"}</p>
          <p>ART: {contract.artNumber ?? "—"}</p>
        </div>
        <div>
          <h2 className="font-bold">Vigência e frequência</h2>
          <p>{formatDate(contract.startDate)} a {contract.endDate ? formatDate(contract.endDate) : "sem término"}</p>
          <p>{FREQUENCY_LABEL[contract.frequency]}</p>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-bold">Equipamentos cobertos</h2>
        <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-black/30">
              <th className="py-2 pr-2">Equipamento</th>
              <th className="px-2 py-2">Tipo</th>
              <th className="px-2 py-2">Ambiente</th>
              <th className="px-2 py-2">Série</th>
              <th className="py-2 pl-2">Capacidade</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map((unit) => (
              <tr key={unit.id} className="border-b border-black/10">
                <td className="py-2 pr-2 font-semibold">{unit.brand} {unit.model}</td>
                <td className="px-2 py-2">{EQUIPMENT_TYPE_LABEL[unit.type]}</td>
                <td className="px-2 py-2">{unit.environment ?? "—"}</td>
                <td className="px-2 py-2">{unit.serial ?? "—"}</td>
                <td className="py-2 pl-2">{unit.btu.toLocaleString("pt-BR")} BTUs</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-bold">Visitas e comprovação</h2>
        <table className="mt-2 w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-black/30">
              <th className="py-2 pr-2">Competência</th>
              <th className="px-2 py-2">Prevista para</th>
              <th className="px-2 py-2">Status</th>
              <th className="py-2 pl-2">Concluída em</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((visit) => (
              <tr key={visit.id} className="border-b border-black/10">
                <td className="py-2 pr-2">{visit.periodKey}</td>
                <td className="px-2 py-2">{formatDate(visit.dueDate)}</td>
                <td className="px-2 py-2">{VISIT_STATUS_LABEL[visit.status]}</td>
                <td className="py-2 pl-2">{visit.completedAt ? formatDate(visit.completedAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="mt-10 border-t border-black/20 pt-4 text-xs text-black/60">
        <p>Relatório gerado pelo Lavô em {formatDate(new Date().toISOString())}. Este documento organiza o controle operacional de manutenção preventiva; a conformidade legal deve ser validada pelo responsável técnico habilitado.</p>
      </footer>
    </main>
  );
}
