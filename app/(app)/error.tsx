"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[app:error]", error.digest ?? "sem digest");
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-card bg-tone-danger text-danger">
        <AlertTriangle className="size-7" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-title font-extrabold text-fg">Algo saiu do esperado</h1>
      <p className="mt-2 text-body text-fg-soft">
        Não foi possível carregar esta tela. Seus dados estão salvos — tente novamente. Se persistir, fale com o
        suporte informando o código abaixo.
      </p>
      {error.digest ? (
        <code className="mt-3 rounded-field bg-surface-sunken px-3 py-1.5 text-caption text-fg-soft">{error.digest}</code>
      ) : null}
      <Button className="mt-6" onClick={reset} icon={<RefreshCw className="size-4" aria-hidden="true" />}>
        Tentar novamente
      </Button>
    </div>
  );
}
