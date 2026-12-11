"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteCustomerAction } from "@/server/actions/customers";

export function DeleteCustomerButton({ customerId, customerName }: { customerId: string; customerName: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  return (
    <ConfirmDialog
      trigger={
        <Button variant="secondary" icon={<Trash2 className="size-4" aria-hidden="true" />}>
          Excluir
        </Button>
      }
      title={`Excluir ${customerName}?`}
      description="Orçamentos e fotos ficam arquivados por 30 dias. OS em andamento impedem a exclusão."
      confirmLabel="Excluir cliente"
      destructive
      loading={loading}
      onConfirm={async () => {
        setLoading(true);
        try {
          const result = await deleteCustomerAction(customerId);
          if (result?.error) {
            toast({ title: "Não foi possível excluir", description: result.error, tone: "error" });
            return;
          }
          toast({ title: "Cliente arquivado", description: "Você tem 30 dias para restaurar pelo suporte." });
          router.push("/clientes");
          router.refresh();
        } finally {
          setLoading(false);
        }
      }}
    />
  );
}
