import { createContext, useContext } from "react";
import type { Session } from "@supabase/supabase-js";

export interface SessaoValor {
  sessao: Session | null;
  carregando: boolean;
  sair: () => Promise<void>;
}

export const SessaoContext = createContext<SessaoValor | null>(null);

export function useSessao(): SessaoValor {
  const contexto = useContext(SessaoContext);
  if (!contexto) throw new Error("useSessao precisa estar dentro de SessaoProvider.");
  return contexto;
}
