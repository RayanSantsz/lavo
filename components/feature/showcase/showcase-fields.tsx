"use client";

import { useState } from "react";
import { CurrencyField, TextField } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function ShowcaseFields() {
  const [value, setValue] = useState(24000);
  const [submitted, setSubmitted] = useState(false);
  const { toast } = useToast();

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <TextField
        label="Telefone"
        defaultValue="(11) 9999"
        mask="phone"
        error={submitted ? "Informe o DDD e 9 dígitos." : undefined}
        required
        hint="Máscara aplicada enquanto você digita."
      />
      <CurrencyField
        label="Valor do serviço"
        valueCents={value}
        onValueChange={setValue}
        hint="Valores são inteiros em centavos, nunca float."
      />
      <TextField label="CEP" defaultValue="01310-100" mask="cep" success="Endereço encontrado." />
      <div className="flex items-end">
        <Button
          variant="secondary"
          onClick={() => {
            setSubmitted(true);
            toast({
              title: "Validação demonstrada",
              description: "O campo de telefone mostra erro inline com aria-invalid.",
              tone: "info",
            });
          }}
        >
          Testar validação
        </Button>
      </div>
    </div>
  );
}
