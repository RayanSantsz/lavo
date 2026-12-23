"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2, MapPin } from "lucide-react";
import type { z } from "zod";
import { customerSchema } from "@/lib/schemas";
import { Textarea, TextField } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { saveCustomerAction } from "@/server/actions/customers";
import type { Customer } from "@/domain/entities";
import { formatCep, formatDocument, formatPhoneBR, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/cn";
import { returnToFieldErrors } from "@/lib/form-errors";

type FormValues = z.infer<typeof customerSchema>;

const origins = ["Indicação", "Google", "Instagram", "WhatsApp", "Parceria", "Outro"];

export function CustomerForm({ customer }: { customer?: Customer }) {
  const router = useRouter();
  const { toast } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string>();
  const [cepState, setCepState] = useState<{ loading: boolean; success?: string; error?: string }>({ loading: false });
  const [cnpjState, setCnpjState] = useState<{ loading: boolean; success?: string; error?: string }>({ loading: false });
  const [lockedByLookup, setLockedByLookup] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      type: customer?.type ?? "PF",
      name: customer?.name ?? "",
      phone: customer?.phone ? formatPhoneBR(customer.phone) : "",
      email: customer?.email ?? "",
      document: customer?.document ? formatDocument(customer.document) : "",
      cep: customer?.address?.cep ? formatCep(customer.address.cep) : "",
      street: customer?.address?.street ?? "",
      number: customer?.address?.number ?? "",
      complement: customer?.address?.complement ?? "",
      district: customer?.address?.district ?? "",
      city: customer?.address?.city ?? "São Paulo",
      state: customer?.address?.state ?? "SP",
      origin: customer?.origin ?? "",
      notes: customer?.notes ?? "",
    },
  });

  const type = form.watch("type");
  const documentValue = form.watch("document");
  const cepValue = form.watch("cep");

  async function lookupCep() {
    const cep = onlyDigits(cepValue ?? "");
    if (cep.length !== 8) {
      setCepState({ loading: false, error: "Informe um CEP com 8 dígitos." });
      return;
    }
    setCepState({ loading: true });
    try {
      const response = await fetch(`/api/cep?cep=${cep}`);
      const data = (await response.json()) as {
        street?: string;
        district?: string;
        city?: string;
        state?: string;
        error?: string;
      };
      if (!response.ok) {
        setCepState({ loading: false, error: data.error ?? "CEP não encontrado. Preencha manualmente." });
        return;
      }
      form.setValue("street", data.street ?? "", { shouldValidate: true });
      form.setValue("district", data.district ?? "", { shouldValidate: true });
      form.setValue("city", data.city ?? "", { shouldValidate: true });
      form.setValue("state", data.state ?? "", { shouldValidate: true });
      form.setValue("cep", cep, { shouldValidate: true });
      setCepState({ loading: false, success: "Endereço encontrado." });
    } catch {
      setCepState({ loading: false, error: "Não foi possível consultar agora. Preencha manualmente." });
    }
  }

  async function lookupCnpj() {
    const digits = onlyDigits(documentValue ?? "");
    if (digits.length !== 14) {
      setCnpjState({ loading: false, error: "Informe um CNPJ com 14 dígitos." });
      return;
    }
    setCnpjState({ loading: true });
    try {
      const response = await fetch(`/api/cnpj?cnpj=${digits}`);
      const data = (await response.json()) as {
        name?: string;
        cep?: string;
        street?: string;
        number?: string;
        complement?: string;
        district?: string;
        city?: string;
        state?: string;
        phone?: string;
        email?: string;
        error?: string;
      };
      if (!response.ok) {
        setCnpjState({ loading: false, error: data.error ?? "Não foi possível consultar o CNPJ." });
        return;
      }
      if (data.name) form.setValue("name", data.name, { shouldValidate: true });
      if (data.phone) form.setValue("phone", formatPhoneBR(data.phone), { shouldValidate: true });
      if (data.email) form.setValue("email", data.email, { shouldValidate: true });
      if (data.cep) form.setValue("cep", formatCep(data.cep), { shouldValidate: true });
      if (data.street) form.setValue("street", data.street, { shouldValidate: true });
      if (data.number) form.setValue("number", data.number, { shouldValidate: true });
      if (data.complement) form.setValue("complement", data.complement, { shouldValidate: true });
      if (data.district) form.setValue("district", data.district, { shouldValidate: true });
      if (data.city) form.setValue("city", data.city, { shouldValidate: true });
      if (data.state) form.setValue("state", data.state, { shouldValidate: true });
      setLockedByLookup(true);
      setCnpjState({ loading: false, success: "Dados preenchidos pela consulta." });
    } catch {
      setCnpjState({ loading: false, error: "Não foi possível consultar o CNPJ agora." });
    }
  }

  function onSubmit() {
    if (!formRef.current) return;
    const formData = new FormData(formRef.current);
    if (customer?.id) formData.set("id", customer.id);
    setServerError(undefined);
    startTransition(async () => {
      const result = await saveCustomerAction({}, formData);
      if (!result) return;
      if (result.error) {
        setServerError(result.error);
        toast({ title: "Não foi possível salvar", description: result.error, tone: "error" });
        return;
      }
      const fields = returnToFieldErrors(result);
      if (fields) {
        for (const [field, message] of Object.entries(fields)) {
          form.setError(field as keyof FormValues, { message });
        }
        setServerError("Revise os campos destacados.");
        return;
      }
      toast({ title: customer ? "Cliente atualizado" : "Cliente criado", description: "Os dados já estão disponíveis." });
      router.refresh();
    });
  }

  return (
    <form
      ref={formRef}
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-6"
      noValidate
    >
      {serverError ? (
        <p role="alert" className="rounded-field border border-danger/40 bg-tone-danger px-3 py-2.5 text-body text-danger">
          {serverError}
        </p>
      ) : null}

      <section className="card-surface p-5 sm:p-6">
        <h2 className="text-subtitle font-semibold text-fg">Dados do cliente</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div>
            <span className="mb-1.5 block text-subtitle font-semibold text-fg">Tipo</span>
            <div className="inline-flex rounded-pill border border-border bg-surface-sunken p-1">
              {(["PF", "PJ"] as const).map((option) => (
                <label
                  key={option}
                  className={cn(
                    "flex min-h-9 cursor-pointer items-center rounded-pill px-4 text-body font-semibold transition-fast",
                    type === option ? "bg-surface text-fg shadow-e1" : "text-fg-soft hover:text-fg",
                  )}
                >
                  <input type="radio" value={option} {...form.register("type")} className="sr-only" />
                  {option === "PF" ? "Pessoa física" : "Pessoa jurídica"}
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={type === "PJ" ? "Nome fantasia" : "Nome completo"}
              required
              error={form.formState.errors.name?.message}
              readOnly={lockedByLookup}
              {...form.register("name")}
            />
            <TextField
              label="Telefone"
              mask="phone"
              inputMode="tel"
              required
              error={form.formState.errors.phone?.message}
              hint="DDD + 9 dígitos. Usado para WhatsApp."
              {...form.register("phone")}
            />
            <TextField
              label="E-mail"
              type="email"
              optional
              error={form.formState.errors.email?.message}
              {...form.register("email")}
            />
            <TextField
              label={type === "PJ" ? "CNPJ" : "CPF"}
              mask="document"
              optional={type === "PF"}
              error={form.formState.errors.document?.message ?? cnpjState.error}
              success={cnpjState.success}
              readOnly={lockedByLookup}
              labelAction={
                type === "PJ" ? (
                  <button
                    type="button"
                    onClick={lookupCnpj}
                    className="inline-flex items-center gap-1 rounded-xs text-caption font-semibold text-accent hover:underline"
                  >
                    {cnpjState.loading ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : null}
                    Consultar CNPJ
                  </button>
                ) : null
              }
              {...form.register("document")}
            />
          </div>
          {lockedByLookup ? (
            <button
              type="button"
              onClick={() => setLockedByLookup(false)}
              className="self-start rounded-xs text-caption font-semibold text-accent hover:underline"
            >
              Editar manualmente
            </button>
          ) : null}
        </div>
      </section>

      <section className="card-surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-fg-soft" strokeWidth={1.8} aria-hidden="true" />
          <h2 className="text-subtitle font-semibold text-fg">Endereço</h2>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField
            label="CEP"
            mask="cep"
            optional
            error={form.formState.errors.cep?.message ?? cepState.error}
            success={cepState.success}
            labelAction={
              <button
                type="button"
                onClick={lookupCep}
                className="inline-flex items-center gap-1 rounded-xs text-caption font-semibold text-accent hover:underline"
              >
                {cepState.loading ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : null}
                Buscar CEP
              </button>
            }
            {...form.register("cep")}
          />
          <TextField label="Rua / logradouro" optional {...form.register("street")} />
          <div className="grid grid-cols-[1fr_100px] gap-4">
            <TextField label="Número" optional {...form.register("number")} />
            <TextField label="UF" optional maxLength={2} {...form.register("state")} />
          </div>
          <TextField label="Complemento" optional {...form.register("complement")} />
          <TextField label="Bairro" optional {...form.register("district")} />
          <TextField label="Cidade" optional {...form.register("city")} />
        </div>
      </section>

      <section className="card-surface p-5 sm:p-6">
        <h2 className="text-subtitle font-semibold text-fg">Relacionamento e privacidade</h2>
        <div className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Origem do contato</span>
            <select
              className="h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent"
              {...form.register("origin")}
            >
              <option value="">Selecione</option>
              {origins.map((origin) => (
                <option key={origin} value={origin}>
                  {origin}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">
              Observações <span className="text-caption font-normal text-fg-muted">(opcional)</span>
            </span>
            <Textarea
              placeholder="Preferências de contato, acesso ao imóvel, detalhes do estofado…"
              {...form.register("notes")}
            />
          </label>
          <label className="flex items-start gap-2.5 text-caption text-fg-soft">
            <input
              type="checkbox"
              name="consent"
              defaultChecked={customer?.consent.granted ?? false}
              className="mt-0.5 size-4 shrink-0 rounded-xs border-control-border accent-accent"
            />
            <span>
              O cliente autorizou o uso dos dados para execução do serviço e contato, conforme a LGPD. Registramos data
              e origem do consentimento.
            </span>
          </label>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link
          href={customer ? `/clientes/${customer.id}` : "/clientes"}
          className="inline-flex min-h-11 items-center rounded-pill px-4 text-body font-semibold text-accent hover:bg-accent-soft/60"
        >
          Cancelar
        </Link>
        <Button type="submit" loading={pending} icon={!pending ? <Check className="size-4" aria-hidden="true" /> : null}>
          {customer ? "Salvar alterações" : "Criar cliente"}
        </Button>
      </div>
    </form>
  );
}
