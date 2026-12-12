"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import {
  addAcCatalogTemplateAction,
  createCatalogItemAction,
  updateSegmentsAction,
  updateTenantAction,
  type SettingsActionState,
} from "@/server/actions/settings";
import type { ServiceLine, Tenant } from "@/domain/entities";
import { formatCurrencyInput, formatPhoneBR, parseCurrencyToCents } from "@/lib/masks";

const initial: SettingsActionState = {};

export function TenantSettingsForm({ tenant }: { tenant: Tenant }) {
  const [state, formAction, pending] = useActionState(updateTenantAction, initial);
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      toast({ title: "Dados da empresa atualizados" });
      router.refresh();
    } else if (state.error) {
      toast({ title: "Não foi possível salvar", description: state.error, tone: "error" });
    }
  }, [state, router, toast]);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2">
      <TextField label="Nome da empresa" name="name" defaultValue={tenant.name} required error={state.fieldErrors?.name?.[0]} />
      <TextField
        label="CNPJ"
        name="document"
        mask="document"
        defaultValue={tenant.document}
        error={state.fieldErrors?.document?.[0]}
      />
      <TextField
        label="Telefone"
        name="phone"
        mask="phone"
        defaultValue={formatPhoneBR(tenant.phone)}
        error={state.fieldErrors?.phone?.[0]}
      />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        defaultValue={tenant.email}
        error={state.fieldErrors?.email?.[0]}
      />
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending} icon={!pending ? <Save className="size-4" aria-hidden="true" /> : null}>
          Salvar alterações
        </Button>
      </div>
    </form>
  );
}

export function NewCatalogItemDialog() {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(24000);
  const [state, formAction, pending] = useActionState(createCatalogItemAction, initial);
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      toast({ title: "Serviço adicionado ao catálogo" });
      setOpen(false);
      router.refresh();
    } else if (state.error) {
      toast({ title: "Não foi possível adicionar", description: state.error, tone: "error" });
    }
  }, [state, router, toast]);

  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="secondary" size="sm" icon={<Plus className="size-4" aria-hidden="true" />}>
          Novo serviço
        </Button>
      }
      title="Novo serviço"
      description="Preço base usado no editor de orçamento."
    >
      <form action={formAction} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField label="Nome" name="name" required placeholder="Ex.: Higienização de sofá 3 lugares" error={state.fieldErrors?.name?.[0]} />
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-subtitle font-semibold text-fg">Categoria</span>
          <select
            name="category"
            className="h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent"
            defaultValue="lavagem"
          >
            <option value="lavagem">Lavagem / higienização</option>
            <option value="reforma">Reforma</option>
            <option value="impermeabilizacao">Impermeabilização</option>
            <option value="outro">Outro</option>
          </select>
        </label>
        <TextField label="Unidade" name="unit" required placeholder="peça, m², jogo…" error={state.fieldErrors?.unit?.[0]} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="catalog-price" className="text-subtitle font-semibold text-fg">
            Preço base
          </label>
          <span className="relative block">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body text-fg-soft">R$</span>
            <input
              id="catalog-price"
              inputMode="numeric"
              value={formatCurrencyInput(price)}
              onChange={(event) => setPrice(parseCurrencyToCents(event.target.value))}
              className="min-h-11 w-full rounded-field border border-control-border bg-surface py-2 pl-9 pr-3 text-body tabular focus:border-accent focus:outline-2 focus:outline-accent"
            />
          </span>
          <input type="hidden" name="basePriceCents" value={price} />
          {state.fieldErrors?.basePriceCents?.[0] ? (
            <p className="text-caption text-danger">{state.fieldErrors.basePriceCents[0]}</p>
          ) : null}
        </div>
        <TextField
          label="Tempo estimado (min)"
          name="estimatedMinutes"
          inputMode="numeric"
          required
          defaultValue="90"
          error={state.fieldErrors?.estimatedMinutes?.[0]}
        />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="text" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} icon={<Sparkles className="size-4" aria-hidden="true" />}>
            Adicionar serviço
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function SegmentSettingsForm({ segments }: { segments: ServiceLine[] }) {
  const [state, formAction, pending] = useActionState(updateSegmentsAction, initial);
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      toast({ title: "Linhas de serviço atualizadas" });
      router.refresh();
    } else if (state.error) {
      toast({ title: "Não foi possível salvar", description: state.error, tone: "error" });
    }
  }, [state, router, toast]);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-field border border-border px-3 text-body text-fg">
        <input type="checkbox" name="segments" value="estofados" defaultChecked={segments.includes("estofados")} className="size-4 accent-[var(--accent)]" />
        <span><span className="block font-semibold">Estofados</span><span className="block text-caption text-fg-soft">Higienização, reforma e impermeabilização</span></span>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-field border border-border px-3 text-body text-fg">
        <input type="checkbox" name="segments" value="climatizacao" defaultChecked={segments.includes("climatizacao")} className="size-4 accent-[var(--accent)]" />
        <span><span className="block font-semibold">Ar-condicionado</span><span className="block text-caption text-fg-soft">Equipamentos, manutenção e contratos preventivos</span></span>
      </label>
      {state.error ? <p role="alert" className="text-caption text-danger">{state.error}</p> : null}
      <Button type="submit" variant="secondary" size="sm" loading={pending} icon={!pending ? <Save className="size-4" aria-hidden="true" /> : undefined}>
        Salvar linhas
      </Button>
    </form>
  );
}

export function AddAcCatalogButton() {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function add() {
    startTransition(async () => {
      const result = await addAcCatalogTemplateAction();
      if (result.error) {
        toast({ title: "Não foi possível adicionar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Catálogo de climatização pronto", description: `${result.added ?? 0} serviço(s) adicionado(s).` });
      router.refresh();
    });
  }

  return (
    <Button variant="secondary" size="sm" loading={pending} onClick={add} icon={!pending ? <Sparkles className="size-4" aria-hidden="true" /> : undefined}>
      Catálogo de climatização
    </Button>
  );
}

