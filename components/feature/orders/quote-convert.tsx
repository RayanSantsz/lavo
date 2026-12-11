"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { convertQuoteToOrderAction } from "@/server/actions/quotes";

/** Converte um orçamento aprovado em OS sem recriar itens e valores. */
export function ConvertQuoteButton({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      loading={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await convertQuoteToOrderAction(quoteId);
          if (result?.error) {
            toast({ title: "Não foi possível converter", description: result.error, tone: "error" });
            return;
          }
          if (result?.orderId) {
            toast({ title: "OS criada", description: "Itens e valores vieram do orçamento aprovado." });
            router.push(`/ordens/${result.orderId}?criada=1`);
          }
        });
      }}
      icon={!pending ? <ArrowRight className="size-4" aria-hidden="true" /> : undefined}
    >
      Converter em OS
    </Button>
  );
}
