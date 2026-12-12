"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, TextField, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { createEquipmentAction, updateEquipmentAction, type EquipmentActionState } from "@/server/actions/equipment";
import { EQUIPMENT_STATUS_LABEL, EQUIPMENT_TYPE_LABEL } from "@/domain/contracts";
import type { Equipment } from "@/domain/entities";
import type { SiteOption } from "@/server/data/queries";

const initial = {};

function dateValue(value?: string) {
  return value ? value.slice(0, 10) : "";
}

export function EquipmentForm({
  customers,
  sites,
  equipment,
}: {
  customers: Array<{ id: string; name: string }>;
  sites: SiteOption[];
  equipment?: Equipment;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const action = equipment ? updateEquipmentAction.bind(null, equipment.id) : createEquipmentAction;
  const [state, formAction, pending] = useActionState<EquipmentActionState, FormData>(action, initial);
  const [customerId, setCustomerId] = useState(equipment?.customerId ?? customers[0]?.id ?? "");
  const customerSites = useMemo(
    () => sites.filter((site) => site.customerId === customerId),
    [sites, customerId],
  );
  const [siteId, setSiteId] = useState(equipment?.siteId ?? customerSites[0]?.id ?? "");

  useEffect(() => {
    if (!equipment && state.error) {
      toast({ title: "Não foi possível cadastrar", description: state.error, tone: "error" });
    }
    if (equipment && state.success) {
      toast({ title: state.success });
      router.refresh();
    }
    if (equipment && state.error) {
      toast({ title: "Não foi possível salvar", description: state.error, tone: "error" });
    }
  }, [state, equipment, router, toast]);

  function changeCustomer(next: string) {
    setCustomerId(next);
    const first = sites.find((site) => site.customerId === next);
    setSiteId(first?.id ?? "");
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
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </Select>
            {state.fieldErrors?.customerId?.[0] ? (
              <p className="text-caption text-danger">{state.fieldErrors.customerId[0]}</p>
            ) : null}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Local de atendimento</span>
            <Select name="siteId" value={siteId} onChange={(event) => setSiteId(event.target.value)} required>
              {customerSites.length === 0 ? <option value="">Nenhum local cadastrado</option> : null}
              {customerSites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.label} · {site.address.district}
                </option>
              ))}
            </Select>
            {state.fieldErrors?.siteId?.[0] ? (
              <p className="text-caption text-danger">{state.fieldErrors.siteId[0]}</p>
            ) : null}
          </label>
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="text-subtitle font-semibold text-fg">Equipamento</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Tipo</span>
            <Select name="type" defaultValue={equipment?.type ?? "split_hi_wall"}>
              {(Object.keys(EQUIPMENT_TYPE_LABEL) as Array<keyof typeof EQUIPMENT_TYPE_LABEL>).map((value) => (
                <option key={value} value={value}>
                  {EQUIPMENT_TYPE_LABEL[value]}
                </option>
              ))}
            </Select>
          </label>
          <TextField label="Capacidade (BTUs)" name="btu" type="number" min={1000} max={200000} required defaultValue={equipment?.btu ?? 12000} error={state.fieldErrors?.btu?.[0]} />
          <TextField label="Marca" name="brand" required defaultValue={equipment?.brand ?? ""} placeholder="Ex.: LG" error={state.fieldErrors?.brand?.[0]} />
          <TextField label="Modelo" name="model" required defaultValue={equipment?.model ?? ""} placeholder="Ex.: Dual Inverter 12.000" error={state.fieldErrors?.model?.[0]} />
          <TextField label="Número de série" name="serial" defaultValue={equipment?.serial ?? ""} error={state.fieldErrors?.serial?.[0]} />
          <TextField label="Tensão" name="voltage" defaultValue={equipment?.voltage ?? "220V"} placeholder="220V" error={state.fieldErrors?.voltage?.[0]} />
          <TextField label="Ambiente" name="environment" defaultValue={equipment?.environment ?? ""} placeholder="Sala, quarto, loja…" error={state.fieldErrors?.environment?.[0]} />
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Status</span>
            <Select name="status" defaultValue={equipment?.status ?? "ativo"}>
              {(Object.keys(EQUIPMENT_STATUS_LABEL) as Array<keyof typeof EQUIPMENT_STATUS_LABEL>).map((value) => (
                <option key={value} value={value}>
                  {EQUIPMENT_STATUS_LABEL[value]}
                </option>
              ))}
            </Select>
          </label>
          <TextField label="Unidade interna" name="indoorUnit" defaultValue={equipment?.indoorUnit ?? ""} error={state.fieldErrors?.indoorUnit?.[0]} />
          <TextField label="Unidade externa" name="outdoorUnit" defaultValue={equipment?.outdoorUnit ?? ""} error={state.fieldErrors?.outdoorUnit?.[0]} />
          <TextField label="Instalação" name="installedAt" type="date" defaultValue={dateValue(equipment?.installedAt)} error={state.fieldErrors?.installedAt?.[0]} />
          <TextField label="Garantia até" name="warrantyUntil" type="date" defaultValue={dateValue(equipment?.warrantyUntil)} error={state.fieldErrors?.warrantyUntil?.[0]} />
          <TextField label="Etiqueta / QR" name="tag" defaultValue={equipment?.tag ?? ""} placeholder="EQ-0001" error={state.fieldErrors?.tag?.[0]} />
        </div>
        <div className="mt-4">
          <TextField label="Observações" name="notes" defaultValue={equipment?.notes ?? ""} error={state.fieldErrors?.notes?.[0]} />
        </div>
      </section>

      <div className="card-surface sticky bottom-2 z-sticky flex flex-wrap items-center justify-between gap-3 p-4">
        <Link href={equipment ? `/equipamentos/${equipment.id}` : "/equipamentos"} className="inline-flex min-h-11 items-center rounded-pill px-4 text-body font-semibold text-accent hover:bg-accent-soft/60">
          Cancelar
        </Link>
        <Button type="submit" loading={pending} icon={!pending ? equipment ? <Save className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" /> : undefined}>
          {equipment ? "Salvar equipamento" : "Cadastrar equipamento"}
        </Button>
      </div>
    </form>
  );
}
