"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { cancelOrderAction } from "@/server/actions/orders";
import { workOrderNumberLabel } from "@/domain/quote";

export function CancelOrderDialog({
  orderId,
  orderNumber,
  trigger,
}: {
  orderId: string;
  orderNumber: number;
  trigger: ReactNode;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  return (
    <ConfirmDialog
      trigger={trigger}
      title={`Cancelar ${workOrderNumberLabel(orderNumber)}?`}
      description="A OS sai da produção e os pagamentos pagos viram estorno. O motivo fica no histórico e não pode ser removido."
      confirmLabel="Cancelar OS"
      cancelLabel="Manter OS"
      destructive
      requireReason
      reasonLabel="Motivo do cancelamento"
      loading={loading}
      onConfirm={async (reason) => {
        setLoading(true);
        try {
          const result = await cancelOrderAction(orderId, reason);
          if (result?.error) {
            toast({ title: "Não foi possível cancelar", description: result.error, tone: "error" });
            return;
          }
          toast({
            title: "OS cancelada",
            description: "O motivo foi registrado no histórico da ordem.",
          });
          router.refresh();
        } finally {
          setLoading(false);
        }
      }}
    />
  );
}
