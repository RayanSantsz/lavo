import { QueryClient } from "@tanstack/react-query";

/** Dados que só mudam por ação explícita do tenant podem viver mais no cache. */
export const TEMPO_DADOS_ESTAVEIS = 5 * 60_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});
