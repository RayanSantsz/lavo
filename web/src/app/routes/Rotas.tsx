import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RotaProtegida, RotaPublica } from "@/app/routes/guards";

const LayoutDeAutenticacao = lazy(() =>
  import("@/features/autenticacao/components/LayoutDeAutenticacao").then((modulo) => ({
    default: modulo.LayoutDeAutenticacao,
  })),
);
const PaginaEmConstrucao = lazy(() =>
  import("@/features/autenticacao/pages/PaginaEmConstrucao").then((modulo) => ({
    default: modulo.PaginaEmConstrucao,
  })),
);
const PaginaEntrar = lazy(() =>
  import("@/features/autenticacao/pages/PaginaEntrar").then((modulo) => ({
    default: modulo.PaginaEntrar,
  })),
);
const PaginaInicio = lazy(() =>
  import("@/features/inicio/pages/PaginaInicio").then((modulo) => ({
    default: modulo.PaginaInicio,
  })),
);

function CarregandoRota() {
  return (
    <div className="spa-carregando" role="status">
      Carregando…
    </div>
  );
}

export function Rotas() {
  return (
    <Suspense fallback={<CarregandoRota />}>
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
    </Suspense>
  );
}
