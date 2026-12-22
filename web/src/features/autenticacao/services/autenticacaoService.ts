import { mensagemErroSupabase } from "@/shared/api/erros";
import { supabase, supabaseConfigurado } from "@/shared/api/supabaseClient";
import type { Credenciais } from "@/features/autenticacao/domain/credenciais";

function exigirConfiguracao() {
  if (!supabaseConfigurado) {
    throw new Error(
      "Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY em web/.env.local.",
    );
  }
}

export async function entrar({ email, senha }: Credenciais): Promise<void> {
  exigirConfiguracao();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(mensagemErroSupabase(error));
}

/** Botão de demonstração: só funciona com credenciais de demo definidas no ambiente local. */
export async function entrarDemo(email: string, senha: string): Promise<void> {
  await entrar({ email, senha });
}
