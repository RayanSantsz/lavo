import { createClient } from "@supabase/supabase-js";

/** Variáveis públicas do Vite (nunca coloque segredo com prefixo VITE_). */
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

export const supabaseConfigurado = url.length > 0 && anonKey.length > 0;

/**
 * Cliente Supabase do browser (Auth + PostgREST/RPC + Storage assinado).
 * Sem as variáveis o app não quebra: as telas mostram que falta configuração.
 */
export const supabase = createClient(
  url || "https://placeholder.supabase.co",
  anonKey || "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  },
);
