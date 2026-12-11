"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

export function CancelSubscriptionButton() {
  const { toast } = useToast();

  return (
    <ConfirmDialog
      trigger={
        <Button variant="secondary" icon={<X className="size-4" aria-hidden="true" />}>
          Cancelar assinatura
        </Button>
      }
      title="Cancelar assinatura?"
      description="Você mantém acesso e leitura dos dados até o fim do ciclo atual. Nada é apagado automaticamente."
      confirmLabel="Solicitar cancelamento"
      destructive
      onConfirm={() =>
        toast({
          title: "Solicitação registrada",
          description: "Nosso time entrará em contato para concluir o cancelamento.",
          tone: "info",
        })
      }
    />
  );
}
