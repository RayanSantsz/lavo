"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { markPaymentPaidAction } from "@/server/actions/finance";
import { formatBRL } from "@/lib/format";

export function MarkPaidButton({ paymentId, amountCents }: { paymentId: string; amountCents: number }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await markPaymentPaidAction(paymentId);
          if (result?.error) {
            toast({ title: "Não foi possível baixar", description: result.error, tone: "error" });
            return;
          }
          toast({
            title: "Pagamento confirmado",
            description: `${formatBRL(amountCents)} recebido.`,
          });
          router.refresh();
        })
      }
    >
      {!pending ? <Check className="size-3.5" aria-hidden="true" /> : null}
      Marcar como pago
    </Button>
  );
}
