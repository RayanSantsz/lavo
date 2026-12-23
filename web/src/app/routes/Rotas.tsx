import { Navigate, Route, Routes } from "react-router-dom";
import { RotaProtegida, RotaPublica } from "@/app/routes/guards";
import { LayoutDeAutenticacao } from "@/features/autenticacao/components/LayoutDeAutenticacao";
import { PaginaEmConstrucao } from "@/features/autenticacao/pages/PaginaEmConstrucao";
import { PaginaEntrar } from "@/features/autenticacao/pages/PaginaEntrar";
import { PaginaInicio } from "@/features/inicio/pages/PaginaInicio";

export function Rotas() {
  return (
    <Routes>
      <Route element={<RotaProtegida />}>
        <Route path="/" element={<PaginaInicio />} />
      </Route>

      <Route element={<RotaPublica />}>
        <Route element={<LayoutDeAutenticacao />}>
          <Route path="/entrar" element={<PaginaEntrar />} />
          <Route
            path="/cadastro"
            element={
              <PaginaEmConstrucao
                titulo="Criar conta"
                fase="Fase C — autenticação (Supabase Auth)"
              />
            }
          />
          <Route
            path="/recuperar"
            element={
              <PaginaEmConstrucao
                titulo="Recuperar senha"
                fase="Fase C — autenticação (Supabase Auth)"
              />
            }
          />
        </Route>
      </Route>

      <Route element={<LayoutDeAutenticacao />}>
        <Route
          path="/termos"
          element={<PaginaEmConstrucao titulo="Termos de uso" fase="Fase D — páginas públicas" />}
        />
        <Route
          path="/privacidade"
          element={
            <PaginaEmConstrucao titulo="Política de privacidade" fase="Fase D — páginas públicas" />
          }
        />
        <Route
          path="/site"
          element={<PaginaEmConstrucao titulo="Site" fase="Fase D — landing" />}
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
