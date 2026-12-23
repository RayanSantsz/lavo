"use client";

import { useTransition } from "react";
import { signOutAction } from "@/server/actions/auth";

type SignOutButtonProps = {
  className?: string;
  children: React.ReactNode;
};

/**
 * Logout em um clique. A action só invalida a sessão; a navegação acontece
 * aqui para não depender do formulário dentro do dropdown (que desmonta ao
 * fechar e podia engolir o redirect).
 */
export function SignOutButton({ className, children }: SignOutButtonProps) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await signOutAction();
          window.location.assign("/entrar");
        })
      }
    >
      {pending ? "Saindo…" : children}
    </button>
  );
}
