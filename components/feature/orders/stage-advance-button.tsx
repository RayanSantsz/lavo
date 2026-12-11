"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { advanceItemStageAction } from "@/server/actions/orders";
import { STAGE_CONFIG, type WorkOrderStage } from "@/domain/work-order/status";

/** Avança a etapa de uma peça. O status macro é recalculado pelo servidor. */
export function StageAdvanceButton({
  orderId,
  itemId,
  piece,
  nextStage,
  disabled = false,
}: {
  orderId: string;
  itemId: string;
  piece: string;
  nextStage: WorkOrderStage | null;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  if (!nextStage) {
    return (
      <p className="text-caption text-fg-muted">
        {disabled ? "Etapa bloqueada para esta OS." : "Peça na última etapa da produção."}
      </p>
    );
  }

  const nextLabel = STAGE_CONFIG[nextStage].label;

  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      disabled={disabled}
      onClick={() => {
        startTransition(async () => {
          const result = await advanceItemStageAction(orderId, itemId);
          if (result?.error) {
            toast({ title: "Não foi possível avançar", description: result.error, tone: "error" });
            return;
          }
          toast({
            title: "Etapa atualizada",
            description: `${piece} avançou para ${nextLabel}.`,
          });
          router.refresh();
        });
      }}
      icon={!pending ? <ArrowRight className="size-4" aria-hidden="true" /> : undefined}
    >
      {`Avançar para ${nextLabel}`}
    </Button>
  );
}
