import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { Rotas } from "@/app/routes/Rotas";
import { queryClient } from "@/shared/api/queryClient";
import { SessaoProvider } from "@/shared/contexts/SessaoContext";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessaoProvider>
          <Rotas />
        </SessaoProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
