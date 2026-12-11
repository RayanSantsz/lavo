"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { createStockMovementAction, type StockActionState } from "@/server/actions/stock";
import type { StockItem } from "@/domain/entities";

export function StockMovementDialog({ items }: { items: StockItem[] }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<StockActionState, FormData>(createStockMovementAction, {});
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    if (state.error) {
      toast({ title: "Não foi possível movimentar", description: state.error, tone: "error" });
    }
  }, [state.error, toast]);

  useEffect(() => {
    if (state.ok) {
      toast({ title: "Movimentação registrada", description: "Saldo atualizado no estoque." });
      setOpen(false);
      router.refresh();
    }
  }, [state.ok, router, toast]);

  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button icon={<Plus className="size-4" aria-hidden="true" />}>Nova movimentação</Button>
      }
      title="Movimentar estoque"
      description="Entradas, saídas por OS e ajustes de inventário."
    >
      <form action={formAction} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-subtitle font-semibold text-fg">Produto</span>
          <select
            name="stockItemId"
            required
            className="h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent"
          >
            <option value="">Selecione um item</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · saldo {item.balance} {item.unit}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-subtitle font-semibold text-fg">Tipo</span>
            <select
              name="type"
              required
              className="h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent"
            >
              <option value="entrada">Entrada</option>
              <option value="saida">Saída</option>
              <option value="ajuste">Ajuste de inventário</option>
            </select>
          </label>
          <TextField label="Quantidade" name="quantity" inputMode="decimal" required placeholder="Ex.: 1,5" />
        </div>
        <TextField label="Motivo" name="reason" required placeholder="Ex.: uso na OS-2101, compra mensal…" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="text" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} icon={<ArrowDownUp className="size-4" aria-hidden="true" />}>
            Registrar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
