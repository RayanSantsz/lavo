import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { queryClient } from "@/shared/api/queryClient";
import { supabase, supabaseConfigurado } from "@/shared/api/supabaseClient";
import { SessaoContext, type SessaoValor } from "./sessao";

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [carregando, setCarregando] = useState(supabaseConfigurado);

  useEffect(() => {
    if (!supabaseConfigurado) return;
    let ativo = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!ativo) return;
      setSessao(data.session);
      setCarregando(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      setSessao(novaSessao);
      setCarregando(false);
    });

    return () => {
      ativo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const sair = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  }, []);

  const valor = useMemo<SessaoValor>(
    () => ({ sessao, carregando, sair }),
    [sessao, carregando, sair],
  );

  return <SessaoContext.Provider value={valor}>{children}</SessaoContext.Provider>;
}
