"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { endMaintenanceContractAction, generateMaintenanceVisitAction } from "@/server/actions/contracts";

export function ContractActions({
  contractId,
  code,
  status,
  hasPlannedVisit,
}: {
  contractId: string;
  code: string;
  status: "ativa" | "suspensa" | "encerrada";
  hasPlannedVisit: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  function generate() {
    startTransition(async () => {
      const result = await generateMaintenanceVisitAction(contractId);
      if (result.error) {
        toast({ title: "Não foi possível gerar a visita", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Visita gerada", description: "A OS e o agendamento já estão disponíveis." });
      router.refresh();
      if (result.orderId) router.push(`/ordens/${result.orderId}`);
    });
  }

  function end() {
    startTransition(async () => {
      const result = await endMaintenanceContractAction(contractId);
      if (result.error) {
        toast({ title: "Não foi possível encerrar", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Contrato encerrado" });
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {status === "ativa" ? (
        <Button
          onClick={generate}
          loading={pending}
          disabled={!hasPlannedVisit}
          icon={!pending ? <CalendarPlus className="size-4" aria-hidden="true" /> : undefined}
        >
          Gerar próxima visita
        </Button>
      ) : null}
      {status !== "encerrada" ? (
        <Modal
          open={open}
          onOpenChange={setOpen}
          trigger={
            <Button variant="secondary" className="text-danger" icon={<FileCheck2 className="size-4" aria-hidden="true" />}>
              Encerrar contrato
            </Button>
          }
          title="Encerrar contrato"
          description={`O contrato ${code} deixa de gerar novas visitas. O histórico e as OS existentes são preservados.`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
              <Button onClick={end} loading={pending} className="bg-danger text-on-primary hover:bg-danger/90">Encerrar</Button>
            </>
          }
        >
          <p className="text-body text-fg-soft">As visitas futuras serão canceladas. Confirme para continuar.</p>
        </Modal>
      ) : null}
    </div>
  );
}
