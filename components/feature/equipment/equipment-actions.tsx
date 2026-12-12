"use client";

import { useState, useTransition } from "react";
import { Archive, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { archiveEquipmentAction } from "@/server/actions/equipment";

export function EquipmentActions({ equipmentId, label, canDelete = true }: { equipmentId: string; label: string; canDelete?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { toast } = useToast();

  function archive() {
    startTransition(async () => {
      const result = await archiveEquipmentAction(equipmentId);
      if (result.error) {
        toast({ title: "Não foi possível arquivar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Equipamento arquivado" });
      setOpen(false);
      router.push("/equipamentos");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/equipamentos/${equipmentId}/editar`}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-pill border border-control-border bg-surface px-4 text-body font-semibold text-fg transition-fast hover:bg-surface-hover"
      >
        <Pencil className="size-4" aria-hidden="true" />
        Editar
      </Link>
      {canDelete ? (
        <Modal
          open={open}
          onOpenChange={setOpen}
          trigger={
            <Button variant="secondary" className="text-danger">
              <Archive className="size-4" aria-hidden="true" />
              Arquivar
            </Button>
          }
          title="Arquivar equipamento"
          description={`O equipamento "${label}" deixa de aparecer nas listas e não pode gerar novas OS. O histórico é preservado.`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
                Cancelar
              </Button>
              <Button onClick={archive} loading={pending} className="bg-danger text-on-primary hover:bg-danger/90">
                Arquivar
              </Button>
            </>
          }
        >
          <p className="text-body text-fg-soft">
            Esta ação é reversível apenas por um administrador com acesso ao histórico. Confirme para continuar.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
