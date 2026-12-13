"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CurrencyField, Select, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { createMaintenanceContractAction, updateMaintenanceContractAction, type ContractActionState } from "@/server/actions/contracts";
import { BILLING_MODE_LABEL, FREQUENCY_LABEL } from "@/domain/contracts";
import type { MaintenanceContract, MaintenanceFrequency } from "@/domain/entities";
import type { SiteOption } from "@/server/data/queries";

const initial = {};

function dateValue(value?: string) {
  return value ? value.slice(0, 10) : "";
}

export function ContractForm({
  customers,
  sites,
  equipmentOptions,
  staff,
  contract,
  selectedEquipmentIds = [],
}: {
  customers: Array<{ id: string; name: string }>;
  sites: SiteOption[];
  equipmentOptions: Array<{ id: string; customerId: string; siteId: string; label: string }>;
  staff: Array<{ id: string; name: string; role: string }>;
  contract?: MaintenanceContract;
  selectedEquipmentIds?: string[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const action = contract ? updateMaintenanceContractAction.bind(null, contract.id) : createMaintenanceContractAction;
  const [state, formAction, pending] = useActionState<ContractActionState, FormData>(action, initial);
  const [customerId, setCustomerId] = useState(contract?.customerId ?? customers[0]?.id ?? "");
  const customerSites = useMemo(() => sites.filter((site) => site.customerId === customerId), [sites, customerId]);
  const [siteId, setSiteId] = useState(contract?.siteId ?? customerSites[0]?.id ?? "");
  const availableEquipment = useMemo(
    () => equipmentOptions.filter((item) => item.customerId === customerId && item.siteId === siteId),
    [equipmentOptions, customerId, siteId],
  );
  const [selected, setSelected] = useState<string[]>(selectedEquipmentIds);
  const [monthly, setMonthly] = useState(contract?.monthlyValueCents ?? 0);
  const [perVisit, setPerVisit] = useState(contract?.perVisitValueCents ?? 0);

  useEffect(() => {
    if (!contract && state.error) {
      toast({ title: "Não foi possível criar o contrato", description: state.error, tone: "error" });
    }
    if (contract && state.success) {
      toast({ title: state.success });
      router.refresh();
    }
    if (contract && state.error) {
      toast({ title: "Não foi possível salvar", description: state.error, tone: "error" });
    }
  }, [state, contract, router, toast]);

  function changeCustomer(next: string) {
    setCustomerId(next);
    const first = sites.find((site) => site.customerId === next);
    setSiteId(first?.id ?? "");
    setSelected([]);
  }

  function changeSite(next: string) {
    setSiteId(next);
    setSelected([]);
  }

  function toggleEquipment(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.error ? (
        <p role="alert" className="rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          {state.error}
        </p>
      ) : null}

      <section className="card-surface p-5">
        <h2 className="text-subtitle font-semibold text-fg">Cliente e local</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Cliente</span>
            <Select name="customerId" value={customerId} onChange={(event) => changeCustomer(event.target.value)} required>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>{customer.name}</option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Local</span>
            <Select name="siteId" value={siteId} onChange={(event) => changeSite(event.target.value)} required>
              {customerSites.length === 0 ? <option value="">Nenhum local cadastrado</option> : null}
              {customerSites.map((site) => (
                <option key={site.id} value={site.id}>{site.label} · {site.address.district}</option>
              ))}
            </Select>
          </label>
        </div>
      </section>

      <section className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-subtitle font-semibold text-fg">Equipamentos cobertos</h2>
          <span className="text-caption text-fg-muted">{selected.length} selecionado(s)</span>
        </div>
        {availableEquipment.length === 0 ? (
          <p className="mt-3 rounded-field border border-dashed border-border px-3 py-4 text-caption text-fg-muted">
            Nenhum equipamento cadastrado para este cliente e local.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {availableEquipment.map((item) => {
              const checked = selected.includes(item.id);
              return (
                <li key={item.id}>
                  <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-field border px-3 text-body ${checked ? "border-accent bg-accent-soft text-accent" : "border-control-border bg-surface text-fg-soft"}`}>
                    <input
                      type="checkbox"
                      name="equipmentIds"
                      value={item.id}
                      checked={checked}
                      onChange={() => toggleEquipment(item.id)}
                      className="size-4 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 truncate">{item.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {state.fieldErrors?.equipmentIds?.[0] ? (
          <p className="mt-2 text-caption text-danger">{state.fieldErrors.equipmentIds[0]}</p>
        ) : null}
      </section>

      <section className="card-surface p-5">
        <h2 className="text-subtitle font-semibold text-fg">Plano de manutenção</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Frequência</span>
            <Select name="frequency" defaultValue={contract?.frequency ?? "mensal"}>
              {(Object.keys(FREQUENCY_LABEL) as MaintenanceFrequency[]).map((value) => (
                <option key={value} value={value}>{FREQUENCY_LABEL[value]}</option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Cobrança</span>
            <Select name="billingMode" defaultValue={contract?.billingMode ?? "mensal"}>
              {Object.entries(BILLING_MODE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </label>
          <TextField label="Início" name="startDate" type="date" required defaultValue={dateValue(contract?.startDate)} error={state.fieldErrors?.startDate?.[0]} />
          <TextField label="Término" name="endDate" type="date" defaultValue={dateValue(contract?.endDate)} error={state.fieldErrors?.endDate?.[0]} />
          <CurrencyField label="Valor mensal" name="monthlyValueCents" valueCents={monthly} onValueChange={setMonthly} error={state.fieldErrors?.monthlyValueCents?.[0]} />
          <CurrencyField label="Valor por visita" name="perVisitValueCents" valueCents={perVisit} onValueChange={setPerVisit} error={state.fieldErrors?.perVisitValueCents?.[0]} />
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Responsável técnico</span>
            <Select name="assigneeId" defaultValue={contract?.assigneeId ?? ""}>
              <option value="">Sem responsável definido</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </Select>
          </label>
        </div>
      </section>

      <section className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-subtitle font-semibold text-fg">PMOC e responsabilidade técnica</h2>
          <label className="flex items-center gap-2 text-body text-fg-soft">
            <input type="checkbox" name="pmocEnabled" defaultChecked={contract?.pmocEnabled ?? false} className="size-4 accent-[var(--accent)]" />
            Controlar PMOC
          </label>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField label="Responsável técnico (nome)" name="technicalResponsibleName" defaultValue={contract?.technicalResponsibleName ?? ""} error={state.fieldErrors?.technicalResponsibleName?.[0]} />
          <TextField label="Registro / CREA" name="technicalResponsibleDocument" defaultValue={contract?.technicalResponsibleDocument ?? ""} error={state.fieldErrors?.technicalResponsibleDocument?.[0]} />
          <TextField label="ART" name="artNumber" defaultValue={contract?.artNumber ?? ""} error={state.fieldErrors?.artNumber?.[0]} />
          <TextField label="Observações" name="notes" defaultValue={contract?.notes ?? ""} error={state.fieldErrors?.notes?.[0]} />
        </div>
      </section>

      <div className="card-surface sticky bottom-2 z-sticky flex flex-wrap items-center justify-between gap-3 p-4">
        <Link href={contract ? `/contratos/${contract.id}` : "/contratos"} className="inline-flex min-h-11 items-center rounded-pill px-4 text-body font-semibold text-accent hover:bg-accent-soft/60">
          Cancelar
        </Link>
        <Button type="submit" loading={pending} icon={!pending ? contract ? <Save className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" /> : undefined}>
          {contract ? "Salvar contrato" : "Criar contrato"}
        </Button>
      </div>
    </form>
  );
}
