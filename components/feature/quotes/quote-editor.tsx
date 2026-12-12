"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  CalendarDays,
  Car,
  FileText,
  Info,
  MapPin,
  MessageCircle,
  Plus,
  User,
} from "lucide-react";
import { addDays, dateKey, formatBRL } from "@/lib/format";
import { formatQuantidade } from "@/lib/masks";
import { quoteSchema } from "@/lib/schemas";
import { computeQuoteTotals, itemSubtotal, travelTotalCents } from "@/domain/quote";
import type { Address, ServiceCatalogItem, ServiceCategory, ServiceLine } from "@/domain/entities";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Divider } from "@/components/ui/page-header";
import { FieldShell, Input, Select, Textarea, TextField } from "@/components/ui/field";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";
import { useToast } from "@/components/ui/toast";
import {
  MoneyInput,
  QuoteItemRow,
  type QuoteFormInput,
  type QuoteFormValues,
  type QuoteItemFormInput,
} from "@/components/feature/quotes/quote-item-row";
import { saveQuoteAction, type QuoteActionState } from "@/server/actions/quotes";

export interface QuoteCustomerOption {
  id: string;
  name: string;
  phone: string;
  address?: Address;
}

type Intent = "salvar" | "enviar";

const VALIDITY_OPTIONS = [
  { days: 7, label: "7 dias" },
  { days: 15, label: "15 dias" },
  { days: 30, label: "30 dias" },
] as const;

const DEFAULT_RATE_CENTS = 150;
const ROUND_TRIP = true;

function emptyItem(line: ServiceLine = "estofados"): QuoteItemFormInput {
  return {
    description: "",
    category: (line === "climatizacao" ? "higienizacao_ar" : "lavagem") as ServiceCategory,
    quantity: 1,
    unitPriceCents: 0,
  };
}

function addressLabel(address?: Address) {
  if (!address) return "";
  const line = [address.street, address.number].filter(Boolean).join(", ");
  return [line, address.district].filter(Boolean).join(", ");
}

function parseKm(value: string) {
  const parsed = Number.parseFloat(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function InfoHint({ text }: { text: string }) {
  return (
    <span title={text} className="inline-flex align-middle text-fg-muted">
      <Info className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}

export function QuoteEditor({
  customers,
  catalog,
  enabledLines = ["estofados", "climatizacao"],
  defaultLine = "estofados",
}: {
  customers: QuoteCustomerOption[];
  catalog: ServiceCatalogItem[];
  enabledLines?: ServiceLine[];
  defaultLine?: ServiceLine;
}) {
  const { toast } = useToast();
  const intentRef = useRef<Intent>("salvar");
  const [serverState, formAction, actionPending] = useActionState<QuoteActionState, FormData>(saveQuoteAction, {});
  const [isSubmitting, startTransition] = useTransition();

  const [line, setLine] = useState<ServiceLine>(
    enabledLines.length === 1 ? enabledLines[0]! : enabledLines.includes(defaultLine) ? defaultLine : "estofados",
  );
  const [validityDays, setValidityDays] = useState<number>(7);
  const [notesOpen, setNotesOpen] = useState(false);
  const [activeIntent, setActiveIntent] = useState<Intent | null>(null);
  const [editingDiscount, setEditingDiscount] = useState(false);
  const [originLabel, setOriginLabel] = useState("Base da empresa");
  const [distanceInput, setDistanceInput] = useState("0");
  const [rateCents, setRateCents] = useState(DEFAULT_RATE_CENTS);

  const form = useForm<QuoteFormInput, unknown, QuoteFormValues>({
    resolver: zodResolver(quoteSchema),
    defaultValues: {
      customerId: "",
      validUntil: dateKey(addDays(new Date(), 7)),
      discountCents: 0,
      notes: "",
      items: [emptyItem(line)],
    },
  });

  const { fields, append, insert, remove, replace } = useFieldArray({ control: form.control, name: "items" });
  const watchedItems = useWatch({ control: form.control, name: "items" });
  const watchedDiscount = useWatch({ control: form.control, name: "discountCents" });
  const watchedCustomerId = useWatch({ control: form.control, name: "customerId" });

  const selectedCustomer = customers.find((customer) => customer.id === watchedCustomerId);
  const destinationLabel = addressLabel(selectedCustomer?.address);
  const customerCity = selectedCustomer?.address?.city;

  const distanceKm = parseKm(distanceInput);
  const travel = travelTotalCents({ distanceKm, rateCentsPerKm: rateCents, roundTrip: ROUND_TRIP });

  const items = watchedItems ?? [];
  const totals = computeQuoteTotals(
    items.map((item) => ({
      quantity: Number(item?.quantity) || 0,
      unitPriceCents: Number(item?.unitPriceCents) || 0,
    })),
    Number(watchedDiscount) || 0,
    travel.totalCents,
  );

  const pending = actionPending || isSubmitting;
  const itemErrors = form.formState.errors.items;
  const travelError = serverState.fieldErrors?.travel?.[0];
  const hasFieldErrors = Boolean(
    form.formState.errors.customerId || form.formState.errors.validUntil || form.formState.errors.discountCents,
  );

  useEffect(() => {
    if (serverState.error) {
      toast({ title: "Não foi possível salvar", description: serverState.error, tone: "error" });
    }
    const fieldErrors = serverState.fieldErrors ?? {};
    const mappings: Array<["customerId" | "validUntil" | "discountCents" | "notes", string[] | undefined]> = [
      ["customerId", fieldErrors.customerId],
      ["validUntil", fieldErrors.validUntil],
      ["discountCents", fieldErrors.discountCents],
      ["notes", fieldErrors.notes],
    ];
    for (const [field, messages] of mappings) {
      const message = messages?.[0];
      if (message) form.setError(field, { message });
    }
    const itemsMessage = fieldErrors.items?.[0];
    if (itemsMessage) {
      toast({ title: "Revise os itens", description: itemsMessage, tone: "error" });
    }
    if (travelError) {
      toast({ title: "Revise o deslocamento", description: travelError, tone: "error" });
    }
  }, [serverState, form, toast, travelError]);

  function addCatalogItem(entry: ServiceCatalogItem) {
    const next = {
      description: entry.name,
      serviceId: entry.id,
      category: entry.category,
      quantity: 1,
      unitPriceCents: entry.basePriceCents,
    };
    const current = form.getValues("items");
    const onlyBlank =
      current.length === 1 &&
      !current[0]?.description?.trim() &&
      !Number(current[0]?.unitPriceCents);
    if (onlyBlank) {
      form.setValue("items.0", { ...next }, { shouldDirty: true, shouldValidate: false });
      return;
    }
    append(next);
  }

  function duplicateItem(index: number) {
    const current = form.getValues("items")[index] ?? emptyItem();
    insert(index + 1, { ...current });
  }

  function handleValidity(days: number) {
    setValidityDays(days);
    form.setValue("validUntil", dateKey(addDays(new Date(), days)), { shouldValidate: true });
  }

  function handleSubmitIntent(intent: Intent) {
    intentRef.current = intent;
    setActiveIntent(intent);
    void form.handleSubmit(submit)().catch(() => undefined);
  }

  function submit(values: QuoteFormValues) {
    if (pending) return;
    const formData = new FormData();
    formData.set("customerId", values.customerId);
    formData.set("line", line);
    formData.set("validUntil", values.validUntil);
    formData.set("discountCents", String(Math.max(0, Math.round(values.discountCents ?? 0))));
    formData.set("notes", values.notes?.trim() ?? "");
    formData.set(
      "items",
      JSON.stringify(
        values.items.map((item) => ({
          description: item.description.trim(),
          ...(item.serviceId ? { serviceId: item.serviceId } : {}),
          category: item.category,
          line,
          quantity: Math.max(1, Math.round(item.quantity)),
          unitPriceCents: Math.max(0, Math.round(item.unitPriceCents)),
        })),
      ),
    );
    formData.set(
      "travel",
      JSON.stringify({
        originLabel,
        destinationLabel,
        distanceKm,
        billableKm: travel.billableKm,
        rateCentsPerKm: rateCents,
        totalCents: travel.totalCents,
        roundTrip: ROUND_TRIP,
      }),
    );
    formData.set("intent", intentRef.current);
    startTransition(() => formAction(formData));
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmitIntent("salvar");
      }}
      className="flex flex-col gap-5"
    >
      {serverState.error ? (
        <p role="alert" className="rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          {serverState.error}
        </p>
      ) : null}
      {form.formState.isSubmitted && hasFieldErrors ? (
        <p role="alert" className="rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          Revise os campos destacados antes de salvar.
        </p>
      ) : null}

      <Card as="div" className="p-5 sm:p-6">
        <h2 className="text-subtitle font-semibold text-fg">Linha de serviço</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Linha de serviço">
          {enabledLines.map((option) => (
            <label
              key={option}
              className={
                line === option
                  ? "flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-accent bg-accent-soft px-4 text-body font-medium text-accent"
                  : "flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-medium text-fg-soft"
              }
            >
              <input
                type="radio"
                name="quote-line"
                className="sr-only"
                checked={line === option}
                onChange={() => {
                  setLine(option);
                  replace([emptyItem(option)]);
                }}
              />
              {option === "climatizacao" ? "Ar-condicionado" : "Estofados"}
            </label>
          ))}
        </div>
      </Card>

      <div className="flex flex-col gap-5 desk:flex-row desk:items-start">
        <div className="flex min-w-0 flex-col gap-5 desk:flex-1">
          <Card as="div" className="p-5 sm:p-6">
            <Controller
              control={form.control}
              name="customerId"
              render={({ field, fieldState }) => (
                <div>
                  <label htmlFor="quote-customer" className="text-subtitle font-semibold text-fg">
                    Cliente
                  </label>
                  <div className="relative mt-2">
                    <User
                      className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-fg-soft"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <Select
                      id="quote-customer"
                      name={field.name}
                      value={field.value as string}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      invalid={Boolean(fieldState.error)}
                      aria-describedby={fieldState.error ? "quote-customer-error" : "quote-customer-hint"}
                      className="h-12 pl-10 text-subtitle"
                    >
                      <option value="">Selecione um cliente</option>
                      {customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {fieldState.error ? (
                    <p id="quote-customer-error" role="alert" className="mt-1.5 text-caption font-medium text-danger">
                      {fieldState.error.message}
                    </p>
                  ) : (
                    <p id="quote-customer-hint" className="mt-1.5 text-caption text-fg-muted">
                      O endereço do cliente vira o destino do deslocamento.
                    </p>
                  )}
                </div>
              )}
            />
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="text-heading font-bold text-fg">Serviços do orçamento</h2>
            <p className="mt-0.5 text-body text-fg-soft">
              {line === "climatizacao" ? "Higienização, manutenção e reparo de ar-condicionado" : "Itens de limpeza e proteção de estofados"}
            </p>

            <div className="mt-4 flex flex-col gap-4 xl:flex-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={line === "climatizacao" ? "/landing/header-limpo.jpg" : "/demo/catalogo-sofa.jpg"}
                alt={line === "climatizacao" ? "Sala com sofá e ar-condicionado limpos" : "Sofá claro higienizado em uma sala de estar"}
                className="h-40 w-full shrink-0 rounded-card object-cover xl:h-48 xl:w-48"
              />

              <div className="@container min-w-0 flex-1">
                <div className="hidden items-center gap-3 border-b border-border pb-2 text-caption font-semibold text-fg-soft @min-[35rem]:flex">
                  <span className="min-w-48 basis-48 grow">Serviço</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="w-28 text-center">Quantidade</span>
                    <span className="w-24 text-left">Valor unitário</span>
                    <span className="w-20 text-right">Total</span>
                    <span className="w-9">
                      <span className="sr-only">Ações</span>
                    </span>
                  </span>
                </div>

                {fields.length === 0 ? (
                  <p className="mt-3 rounded-field border border-dashed border-border bg-surface-sunken px-4 py-5 text-center text-body text-fg-soft">
                    Nenhum item no orçamento. Adicione um serviço para continuar.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {fields.map((field, index) => {
                      const rowErrors = form.formState.errors.items?.[index];
                      const rowError =
                        rowErrors?.description?.message ??
                        rowErrors?.quantity?.message ??
                        rowErrors?.unitPriceCents?.message;
                      return (
                        <Controller
                          key={field.id}
                          control={form.control}
                          name={`items.${index}`}
                          render={({ field: itemField }) => {
                            const item = itemField.value ?? emptyItem();
                            const subtotalCents = itemSubtotal({
                              quantity: Number(item.quantity) || 0,
                              unitPriceCents: Number(item.unitPriceCents) || 0,
                            });
                            return (
                              <QuoteItemRow
                                index={index}
                                description={typeof item.description === "string" ? item.description : ""}
                                category={item.category}
                                categories={line === "climatizacao" ? ["diagnostico_ar", "higienizacao_ar", "manutencao_ar", "reparo_ar", "recarga_gas", "instalacao_ar"] : ["lavagem", "reforma", "impermeabilizacao", "outro"]}
                                quantity={Number(item.quantity) || 1}
                                unitPriceCents={Number(item.unitPriceCents) || 0}
                                subtotalCents={subtotalCents}
                                error={rowError}
                                onPatch={(patch) => itemField.onChange({ ...item, ...patch })}
                                onRemove={() => remove(index)}
                                onDuplicate={() => duplicateItem(index)}
                              />
                            );
                          }}
                        />
                      );
                    })}
                  </ul>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <Dropdown>
                    <DropdownTrigger asChild>
                      <Button
                        type="button"
                        variant="secondary"
                        icon={<Plus className="size-4" aria-hidden="true" />}
                      >
                        Adicionar item
                      </Button>
                    </DropdownTrigger>
                    <DropdownContent align="start" className="max-h-80 w-72 overflow-y-auto">
                      <DropdownLabel>Do catálogo</DropdownLabel>
                      {catalog.length === 0 ? (
                        <DropdownItem disabled>Nenhum serviço cadastrado</DropdownItem>
                      ) : (
                        catalog
                          .filter((entry) => (entry.line ?? (entry.category.endsWith("_ar") || entry.category === "recarga_gas" ? "climatizacao" : "estofados")) === line)
                          .map((entry) => (
                          <DropdownItem key={entry.id} onSelect={() => addCatalogItem(entry)}>
                            <span className="block truncate">{entry.name}</span>
                            <span className="block text-caption text-fg-muted tabular">
                              {formatBRL(entry.basePriceCents)}
                            </span>
                          </DropdownItem>
                        ))
                      )}
                      <DropdownSeparator />
                      <DropdownItem onSelect={() => append(emptyItem(line))}>Item em branco</DropdownItem>
                    </DropdownContent>
                  </Dropdown>

                  <button
                    type="button"
                    onClick={() => setNotesOpen((open) => !open)}
                    className="inline-flex min-h-11 items-center rounded-pill px-3 text-body font-semibold text-accent transition-fast hover:bg-accent-soft/60 sm:min-h-9"
                  >
                    {notesOpen ? "Ocultar observação" : "Adicionar observação"}
                  </button>
                </div>

                {notesOpen ? (
                  <div className="mt-3">
                    <Textarea
                      aria-label="Observações do orçamento"
                      placeholder="Condições de pagamento, prazo de execução, o que está incluso…"
                      rows={3}
                      {...form.register("notes")}
                    />
                    <p className="mt-1 text-caption text-fg-muted">
                      Aparece no PDF e na página pública. Máximo de 1.000 caracteres.
                    </p>
                    {form.formState.errors.notes?.message ? (
                      <p role="alert" className="mt-1 text-caption font-medium text-danger">
                        {form.formState.errors.notes.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {itemErrors?.message ? (
                  <p role="alert" className="mt-3 text-caption font-medium text-danger">
                    {itemErrors.message}
                  </p>
                ) : null}
              </div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6 @container">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-5 shrink-0 text-fg" strokeWidth={1.8} aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="text-heading font-bold text-fg">Deslocamento</h2>
                <p className="mt-0.5 text-body text-fg-soft">
                  Cálculo da taxa de deslocamento para o atendimento{customerCity ? ` em ${customerCity}` : ""}
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-5 @min-[34rem]:grid-cols-2">
              <div className="flex flex-col gap-4">
                <FieldShell id="travel-origin" label="Origem" hint="De onde a equipe sai para o atendimento.">
                  <Input
                    id="travel-origin"
                    value={originLabel}
                    onChange={(event) => setOriginLabel(event.target.value)}
                    placeholder="Base da empresa"
                    startIcon={<Building2 className="size-4" strokeWidth={1.8} />}
                    maxLength={120}
                  />
                </FieldShell>

                <div className="flex flex-col gap-1.5">
                  <span className="text-subtitle font-semibold text-fg">Destino (local do atendimento)</span>
                  <div className="flex min-h-11 items-center gap-2 rounded-field border border-control-border bg-surface px-3 text-body text-fg-soft">
                    <MapPin className="size-4 shrink-0 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">
                      {destinationLabel || "Selecione um cliente com endereço"}
                    </span>
                  </div>
                  <p className="text-caption text-fg-muted">O destino vem do cadastro do cliente.</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-field bg-accent-soft px-3 py-2.5 text-body text-fg">
                  <Car className="size-4 shrink-0 text-accent" strokeWidth={1.8} aria-hidden="true" />
                  <span>Rota estimada:</span>
                  <span className="font-semibold tabular">{formatQuantidade(distanceKm)} km</span>
                  <span className="text-fg-soft">· ida e volta {formatQuantidade(travel.billableKm)} km</span>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                <div className="grid gap-3 @min-[48rem]:grid-cols-2">
                  <FieldShell
                    id="travel-rate"
                    label="Taxa por km"
                    hint="Valor cobrado por quilômetro rodado."
                    labelAction={<InfoHint text="Defina o valor por quilômetro. O total é calculado na hora." />}
                  >
                    <MoneyInput
                      id="travel-rate"
                      align="left"
                      label="Taxa por quilômetro em reais"
                      valueCents={rateCents}
                      onValueChange={setRateCents}
                      boxed
                    />
                  </FieldShell>

                  <TextField
                    label="Distância (ida)"
                    inputMode="decimal"
                    value={distanceInput}
                    onChange={(event) => setDistanceInput(event.target.value)}
                    hint="Em quilômetros. Ex.: 12,4"
                  />
                </div>

                <div>
                  <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body text-fg-soft">
                    <span className="inline-flex items-center gap-1">
                      Distância faturável (ida e volta)
                      <InfoHint text="Distância considerada na cobrança, com ida e volta." />
                    </span>
                    <span className="font-semibold text-fg tabular">{formatQuantidade(travel.billableKm)} km</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-field bg-accent-soft px-3 py-2.5">
                    <span className="text-body font-bold text-fg">Total do deslocamento</span>
                    <span className="text-heading font-bold text-fg tabular">{formatBRL(travel.totalCents)}</span>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-body text-fg-soft">
                  <input
                    type="checkbox"
                    disabled
                    className="mt-0.5 size-4 shrink-0 rounded-xs border border-control-border"
                  />
                  <span className="inline-flex flex-wrap items-center gap-1">
                    Aplicar taxa mínima de visita
                    <Info className="size-3.5 text-fg-muted" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                </label>
                <p className="text-caption text-fg-muted">Sem taxa mínima configurada para esta empresa.</p>

                <p className="text-caption text-fg-muted italic">Você pode ajustar manualmente antes de enviar.</p>

                {travelError ? (
                  <p role="alert" className="text-caption font-medium text-danger">
                    {travelError}
                  </p>
                ) : null}
              </div>
            </div>
          </Card>
        </div>

        <Card className="p-5 sm:p-6 desk:sticky desk:top-6 desk:w-80 desk:shrink-0">
          <div className="flex items-center gap-2">
            <FileText className="size-5 shrink-0 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-heading font-bold text-fg">Resumo do orçamento</h2>
          </div>

          <dl className="mt-4 flex flex-col gap-2.5 text-body">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-fg-soft">Subtotal (serviços)</dt>
              <dd className="font-semibold text-fg tabular">{formatBRL(totals.subtotalCents)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-fg-soft">Deslocamento</dt>
              <dd className="font-semibold text-fg tabular">{formatBRL(totals.travelCents)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="inline-flex items-center gap-1 text-fg-soft">
                Desconto
                <InfoHint text="Aplicado sobre os serviços. Não abate o deslocamento." />
              </dt>
              <dd className="shrink-0">
                <Controller
                  control={form.control}
                  name="discountCents"
                  render={({ field }) => {
                    const cents = Number(field.value) || 0;
                    if (editingDiscount) {
                      return (
                        <MoneyInput
                          id="quote-discount"
                          autoFocus
                          label="Desconto em reais"
                          valueCents={cents}
                          onValueChange={(value) => field.onChange(Math.min(value, totals.subtotalCents))}
                          onBlur={() => setEditingDiscount(false)}
                          className="h-8 w-28"
                        />
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => setEditingDiscount(true)}
                        aria-label="Editar desconto"
                        className="rounded-xs text-body font-semibold text-accent tabular transition-fast hover:underline"
                      >
                        {formatBRL(totals.discountCents)}
                      </button>
                    );
                  }}
                />
              </dd>
            </div>
          </dl>

          {form.formState.errors.discountCents?.message ? (
            <p role="alert" className="mt-1 text-caption font-medium text-danger">
              {form.formState.errors.discountCents.message}
            </p>
          ) : null}

          <Divider className="my-4" />

          <div className="flex items-center justify-between gap-3 rounded-field bg-accent-soft px-4 py-3">
            <span className="text-heading font-bold text-fg">Total</span>
            <span className="text-display tabular">{formatBRL(totals.totalCents)}</span>
          </div>

          <div className="mt-5">
            <label htmlFor="quote-validity" className="inline-flex items-center gap-2 text-subtitle font-semibold text-fg">
              <CalendarDays className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
              Validade do orçamento
            </label>
            <Select
              id="quote-validity"
              className="mt-2 h-12"
              value={validityDays}
              onChange={(event) => handleValidity(Number(event.target.value))}
            >
              {VALIDITY_OPTIONS.map((option) => (
                <option key={option.days} value={option.days}>
                  {option.label}
                </option>
              ))}
            </Select>
            {form.formState.errors.validUntil?.message ? (
              <p role="alert" className="mt-1 text-caption font-medium text-danger">
                {form.formState.errors.validUntil.message}
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => handleSubmitIntent("salvar")}
              loading={pending && activeIntent === "salvar"}
              disabled={pending}
            >
              Salvar rascunho
            </Button>
            <Button
              type="button"
              size="lg"
              fullWidth
              onClick={() => handleSubmitIntent("enviar")}
              loading={pending && activeIntent === "enviar"}
              disabled={pending}
              icon={!(pending && activeIntent === "enviar") ? <MessageCircle className="size-4" aria-hidden="true" /> : null}
            >
              Enviar pelo WhatsApp
            </Button>
          </div>
          <p className="mt-3 text-caption text-fg-muted">
            Salvamos a proposta e abrimos o link de aprovação no detalhe para você compartilhar no WhatsApp.
          </p>

          <Link
            href="/orcamentos"
            className="mt-2 inline-flex min-h-11 items-center rounded-pill px-2 text-body font-semibold text-fg-soft transition-fast hover:text-fg"
          >
            Cancelar e voltar para a lista
          </Link>
        </Card>
      </div>

      <div className="flex items-start gap-3 rounded-card bg-accent-soft px-4 py-3">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
        <p className="text-body text-fg">
          Este orçamento pode ser aprovado digitalmente pelo cliente e, após a aprovação, ser convertido automaticamente
          em uma ordem de serviço.
        </p>
      </div>
    </form>
  );
}
