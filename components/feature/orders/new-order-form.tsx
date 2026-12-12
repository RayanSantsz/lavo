"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { CalendarDays, Check, Plus, Trash2 } from "lucide-react";
import type { Address, ServiceCategory, ServiceLine } from "@/domain/entities";
import { Button, IconButton } from "@/components/ui/button";
import { CurrencyField, Select, TextField, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { createOrderAction } from "@/server/actions/orders";
import { formatBRL } from "@/lib/format";
import { formatPhoneBR } from "@/lib/masks";
import { cn } from "@/lib/cn";

export interface OrderCustomerOption {
  id: string;
  name: string;
  phone: string;
  document?: string;
  address?: Address;
}

export interface OrderCatalogOption {
  name: string;
  category: ServiceCategory;
  basePriceCents: number;
}

export interface OrderSiteOption {
  id: string;
  customerId: string;
  label: string;
  address: Address;
}

export interface OrderEquipmentOption {
  id: string;
  customerId: string;
  siteId: string;
  label: string;
}

const ESTOFADO_SERVICES: Array<{ value: ServiceCategory; label: string }> = [
  { value: "lavagem", label: "Lavagem" },
  { value: "reforma", label: "Reforma" },
  { value: "impermeabilizacao", label: "Impermeabilização" },
  { value: "outro", label: "Outro" },
];

const AC_SERVICES: Array<{ value: ServiceCategory; label: string }> = [
  { value: "higienizacao_ar", label: "Higienização" },
  { value: "manutencao_ar", label: "Preventiva" },
  { value: "diagnostico_ar", label: "Diagnóstico" },
  { value: "reparo_ar", label: "Reparo" },
  { value: "recarga_gas", label: "Recarga de gás" },
  { value: "instalacao_ar", label: "Instalação" },
];

interface ItemDraft {
  key: number;
  piece: string;
  equipmentId?: string;
  services: ServiceCategory[];
  priceCents: number;
}

function newItem(line: ServiceLine, key = 1): ItemDraft {
  return {
    key,
    piece: "",
    services: [line === "climatizacao" ? "higienizacao_ar" : "lavagem"],
    priceCents: 0,
  };
}

export function NewOrderForm({
  customers,
  catalog,
  sites,
  equipmentOptions,
  enabledLines,
  defaultCustomerId,
  defaultDeadline,
  defaultLine = "estofados",
  defaultEquipmentId,
}: {
  customers: OrderCustomerOption[];
  catalog: OrderCatalogOption[];
  sites: OrderSiteOption[];
  equipmentOptions: OrderEquipmentOption[];
  enabledLines: ServiceLine[];
  defaultCustomerId?: string;
  defaultDeadline: string;
  defaultLine?: ServiceLine;
  defaultEquipmentId?: string;
}) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  const initialEquipment = equipmentOptions.find((item) => item.id === defaultEquipmentId);
  const initialLine: ServiceLine =
    enabledLines.length === 1
      ? enabledLines[0]!
      : initialEquipment
        ? "climatizacao"
        : enabledLines.includes(defaultLine)
          ? defaultLine
          : "estofados";
  const initialCustomerId = initialEquipment?.customerId ?? defaultCustomerId ?? "";

  const [line, setLine] = useState<ServiceLine>(initialLine);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [siteId, setSiteId] = useState(
    initialEquipment?.siteId ??
      sites.find((site) => site.customerId === initialCustomerId)?.id ??
      "",
  );
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [scheduledAt, setScheduledAt] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemDraft[]>(() => {
    if (initialEquipment) {
      return [{ ...newItem("climatizacao"), piece: initialEquipment.label, equipmentId: initialEquipment.id }];
    }
    return [newItem(initialLine)];
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();

  const totalCents = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.priceCents), 0),
    [items],
  );
  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const customerSites = sites.filter((site) => site.customerId === customerId);
  const customerEquipment = equipmentOptions.filter(
    (item) => item.customerId === customerId && (siteId ? item.siteId === siteId : true),
  );
  const serviceOptions = line === "climatizacao" ? AC_SERVICES : ESTOFADO_SERVICES;
  const selectedEquipmentIds = items.map((item) => item.equipmentId).filter(Boolean);

  function resetItems(nextLine: ServiceLine) {
    setItems([newItem(nextLine)]);
    setErrors({});
  }

  function patchItem(key: number, patch: Partial<ItemDraft>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function addItem() {
    setItems((current) => [
      ...current,
      newItem(line, Math.max(0, ...current.map((item) => item.key)) + 1),
    ]);
  }

  function removeItem(key: number) {
    setItems((current) => (current.length === 1 ? current : current.filter((item) => item.key !== key)));
  }

  function validate() {
    const next: Record<string, string> = {};
    if (!customerId) next.customerId = "Selecione o cliente da OS.";
    if (!deadline) next.deadline = "Informe o prazo combinado.";
    if (items.length === 0) next.items = "Adicione ao menos um item.";
    for (const item of items) {
      if (line === "climatizacao") {
        if (!item.equipmentId) next[`equipment-${item.key}`] = "Selecione o equipamento.";
      } else if (item.piece.trim().length < 2) {
        next[`piece-${item.key}`] = "Descreva a peça (mínimo 2 letras).";
      }
      if (item.services.length === 0) next[`services-${item.key}`] = "Escolha ao menos um serviço.";
      if (item.priceCents < 1) next[`price-${item.key}`] = "Informe o valor deste item.";
    }
    return next;
  }

  function focusFirstError(errorMap: Record<string, string>) {
    const first = Object.keys(errorMap)[0];
    if (!first) return;
    const element = document.getElementById(first);
    element?.focus();
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(undefined);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    const formData = new FormData();
    formData.set("customerId", customerId);
    formData.set("line", line);
    if (siteId) formData.set("siteId", siteId);
    formData.set("deadline", deadline);
    if (scheduledAt) formData.set("scheduledAt", scheduledAt);
    formData.set("notes", notes);
    formData.set(
      "items",
      JSON.stringify(
        items.map((item) => ({
          piece: item.piece.trim(),
          line,
          services: item.services,
          ...(item.equipmentId ? { equipmentId: item.equipmentId } : {}),
          priceCents: item.priceCents,
        })),
      ),
    );

    startTransition(async () => {
      const result = await createOrderAction({}, formData);
      if (!result) return;
      if (result.fieldErrors) {
        const mapped: Record<string, string> = {};
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          if (messages && messages.length > 0) mapped[field] = messages[0] as string;
        }
        if (Object.keys(mapped).length > 0) {
          setErrors(mapped);
          focusFirstError(mapped);
          setFormError("Revise os campos destacados antes de criar a OS.");
          return;
        }
      }
      if (result.error) {
        setFormError(result.error);
        toast({ title: "Não foi possível criar a OS", description: result.error, tone: "error" });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? (
        <p role="alert" className="rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          {formError}
        </p>
      ) : null}

      <section className="card-surface p-5 sm:p-6">
        <h2 className="text-subtitle font-semibold text-fg">Linha de serviço</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Linha de serviço">
          {enabledLines.map((option) => (
            <label
              key={option}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border px-4 text-body font-medium transition-fast",
                line === option ? "border-accent bg-accent-soft text-accent" : "border-control-border bg-surface text-fg-soft",
              )}
            >
              <input
                type="radio"
                name="line-choice"
                className="sr-only"
                checked={line === option}
                onChange={() => {
                  setLine(option);
                  resetItems(option);
                }}
              />
              {option === "climatizacao" ? "Ar-condicionado" : "Estofados"}
            </label>
          ))}
        </div>
      </section>

      <section className="card-surface p-5 sm:p-6">
        <h2 className="text-subtitle font-semibold text-fg">Cliente e prazo</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="customerId" className="text-subtitle font-semibold text-fg">
              Cliente<span className="ml-1 text-danger" aria-hidden="true">*</span>
            </label>
            <Select
              id="customerId"
              value={customerId}
              invalid={Boolean(errors.customerId)}
              aria-describedby={errors.customerId ? "customerId-error" : "customerId-hint"}
              onChange={(event) => {
                const next = event.target.value;
                setCustomerId(next);
                setSiteId(sites.find((site) => site.customerId === next)?.id ?? "");
                resetItems(line);
                setErrors((current) => ({ ...current, customerId: "" }));
              }}
            >
              <option value="">Selecione o cliente</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {formatPhoneBR(customer.phone)}
                </option>
              ))}
            </Select>
            {errors.customerId ? (
              <p id="customerId-error" role="alert" className="text-caption font-medium text-danger">{errors.customerId}</p>
            ) : (
              <p id="customerId-hint" className="text-caption text-fg-muted">
                {selectedCustomer?.address
                  ? `Endereço: ${selectedCustomer.address.street}, ${selectedCustomer.address.number} — ${selectedCustomer.address.district}`
                  : "O endereço do atendimento vem do cadastro do cliente."}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="siteId" className="text-subtitle font-semibold text-fg">Local de atendimento</label>
            <Select id="siteId" value={siteId} onChange={(event) => { setSiteId(event.target.value); resetItems(line); }}>
              {customerSites.length === 0 ? <option value="">Endereço principal</option> : null}
              {customerSites.map((site) => (
                <option key={site.id} value={site.id}>{site.label} · {site.address.district}</option>
              ))}
            </Select>
            <p className="text-caption text-fg-muted">Usado para endereço, rota e equipamentos da OS.</p>
          </div>
          <TextField
            id="deadline"
            label="Prazo combinado"
            type="date"
            required
            value={deadline}
            error={errors.deadline}
            hint={line === "climatizacao" ? "Data limite para concluir o atendimento." : "Data limite para concluir a produção."}
            onChange={(event) => { setDeadline(event.target.value); setErrors((current) => ({ ...current, deadline: "" })); }}
          />
          <TextField
            id="scheduledAt"
            label="Agendamento"
            type="datetime-local"
            optional
            value={scheduledAt}
            hint={line === "climatizacao" ? "Janela da visita técnica, se já estiver marcada." : "Coleta ou início do serviço, se já estiver marcado."}
            onChange={(event) => setScheduledAt(event.target.value)}
          />
          <div className="flex items-end">
            <p className="flex items-center gap-2 text-caption text-fg-muted">
              <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
              Você pode ajustar horário e responsável depois, na agenda.
            </p>
          </div>
        </div>
      </section>

      <section className="card-surface p-5 sm:p-6" aria-labelledby="pieces-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="pieces-heading" className="text-subtitle font-semibold text-fg">
              {line === "climatizacao" ? "Equipamentos e serviços" : "Peças e serviços"}
            </h2>
            <p className="mt-0.5 text-caption text-fg-soft">
              {line === "climatizacao"
                ? "Cada equipamento percorre diagnóstico, execução e teste, com checklist próprio."
                : "Cada peça percorre as etapas de produção e pode ter valor próprio."}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={addItem} icon={<Plus className="size-4" aria-hidden="true" />}>
            {line === "climatizacao" ? "Adicionar equipamento" : "Adicionar peça"}
          </Button>
        </div>

        {errors.items ? <p role="alert" className="mt-3 text-caption font-medium text-danger">{errors.items}</p> : null}

        <datalist id="order-catalog-pieces">
          {line === "estofados"
            ? catalog.filter((entry) => entry.category !== "diagnostico_ar" && entry.category !== "higienizacao_ar" && entry.category !== "manutencao_ar" && entry.category !== "reparo_ar" && entry.category !== "recarga_gas" && entry.category !== "instalacao_ar").map((entry) => (
                <option key={entry.name} value={entry.name} />
              ))
            : null}
        </datalist>

        <ol className="mt-4 flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={item.key} className="rounded-card border border-border bg-surface-sunken/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-caption font-semibold tracking-[0.08em] text-fg-soft uppercase">
                  {line === "climatizacao" ? "Equipamento" : "Peça"} {index + 1}
                </h3>
                {items.length > 1 ? (
                  <IconButton label={`Remover item ${index + 1}`} size="sm" onClick={() => removeItem(item.key)}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {line === "climatizacao" ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`equipment-${item.key}`} className="text-subtitle font-semibold text-fg">
                      Equipamento<span className="ml-1 text-danger" aria-hidden="true">*</span>
                    </label>
                    <Select
                      id={`equipment-${item.key}`}
                      value={item.equipmentId ?? ""}
                      invalid={Boolean(errors[`equipment-${item.key}`])}
                      onChange={(event) => {
                        const equipment = customerEquipment.find((entry) => entry.id === event.target.value);
                        patchItem(item.key, {
                          equipmentId: equipment?.id,
                          piece: equipment?.label ?? "",
                        });
                        setErrors((current) => ({ ...current, [`equipment-${item.key}`]: "" }));
                      }}
                    >
                      <option value="">Selecione o equipamento</option>
                      {customerEquipment
                        .filter((equipment) => equipment.id === item.equipmentId || !selectedEquipmentIds.includes(equipment.id))
                        .map((equipment) => (
                          <option key={equipment.id} value={equipment.id}>{equipment.label}</option>
                        ))}
                    </Select>
                    {customerEquipment.length === 0 ? (
                      <p className="text-caption text-fg-muted">
                        Nenhum equipamento neste local. <Link href={`/equipamentos/novo`} className="font-semibold text-accent hover:underline">Cadastrar equipamento</Link>
                      </p>
                    ) : null}
                    {errors[`equipment-${item.key}`] ? (
                      <p role="alert" className="text-caption font-medium text-danger">{errors[`equipment-${item.key}`]}</p>
                    ) : null}
                  </div>
                ) : (
                  <TextField
                    id={`piece-${item.key}`}
                    label="Descrição da peça"
                    placeholder="Ex.: Sofá 3 lugares, colchão casal…"
                    list="order-catalog-pieces"
                    required
                    value={item.piece}
                    error={errors[`piece-${item.key}`]}
                    onChange={(event) => {
                      const piece = event.target.value;
                      const match = catalog.find((entry) => entry.name.toLowerCase() === piece.trim().toLowerCase());
                      patchItem(item.key, {
                        piece,
                        priceCents: item.priceCents < 1 && match ? match.basePriceCents : item.priceCents,
                      });
                      setErrors((current) => ({ ...current, [`piece-${item.key}`]: "" }));
                    }}
                  />
                )}

                <CurrencyField
                  id={`price-${item.key}`}
                  label={line === "climatizacao" ? "Valor do atendimento" : "Valor da peça"}
                  required
                  valueCents={item.priceCents}
                  error={errors[`price-${item.key}`]}
                  onValueChange={(cents) => {
                    patchItem(item.key, { priceCents: cents });
                    setErrors((current) => ({ ...current, [`price-${item.key}`]: "" }));
                  }}
                />
              </div>

              <fieldset className="mt-3" aria-describedby={errors[`services-${item.key}`] ? `services-${item.key}-error` : undefined}>
                <legend className="text-subtitle font-semibold text-fg">
                  Serviços<span className="ml-1 text-danger" aria-hidden="true">*</span>
                </legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {serviceOptions.map((service) => {
                    const checked = item.services.includes(service.value);
                    return (
                      <label
                        key={service.value}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border px-3.5 text-body font-medium transition-fast has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                          checked
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-control-border bg-surface text-fg-soft hover:bg-surface-hover",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() => {
                            const services = checked
                              ? item.services.filter((entry) => entry !== service.value)
                              : [...item.services, service.value];
                            patchItem(item.key, { services });
                            setErrors((current) => ({ ...current, [`services-${item.key}`]: "" }));
                          }}
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-4 items-center justify-center rounded-xs border",
                            checked ? "border-accent bg-accent text-on-primary" : "border-control-border bg-surface",
                          )}
                        >
                          {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                        </span>
                        {service.label}
                      </label>
                    );
                  })}
                </div>
                {errors[`services-${item.key}`] ? (
                  <p id={`services-${item.key}-error`} role="alert" className="mt-1.5 text-caption font-medium text-danger">
                    {errors[`services-${item.key}`]}
                  </p>
                ) : null}
              </fieldset>
            </li>
          ))}
        </ol>
      </section>

      <section className="card-surface p-5 sm:p-6">
        <label htmlFor="notes" className="text-subtitle font-semibold text-fg">
          Observações <span className="text-caption font-normal text-fg-muted">(opcional)</span>
        </label>
        <Textarea
          id="notes"
          className="mt-1.5"
          value={notes}
          maxLength={1000}
          onChange={(event) => setNotes(event.target.value)}
          placeholder={line === "climatizacao" ? "Acesso ao imóvel, horário, restrições do equipamento…" : "Combinações com o cliente, acesso ao imóvel, restrições de horário…"}
        />
      </section>

      <div className="card-surface sticky bottom-2 z-sticky flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-caption text-fg-muted">
            {items.length} {line === "climatizacao" ? (items.length === 1 ? "equipamento" : "equipamentos") : items.length === 1 ? "peça" : "peças"} · prazo {deadline ? deadline.split("-").reverse().join("/") : "não definido"}
          </p>
          <p className="text-title font-bold text-fg tabular">{formatBRL(totalCents)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/ordens" className="inline-flex min-h-11 items-center rounded-pill px-4 text-body font-semibold text-accent hover:bg-accent-soft/60">
            Cancelar
          </Link>
          <Button type="submit" loading={pending} icon={!pending ? <Check className="size-4" aria-hidden="true" /> : undefined}>
            Criar OS
          </Button>
        </div>
      </div>

      <p className="text-caption text-fg-muted">
        Ao criar, a OS entra como <strong className="text-fg-soft">Orçada</strong>. A aprovação e o avanço das etapas ficam registrados no histórico.
      </p>
    </form>
  );
}
