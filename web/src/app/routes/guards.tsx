import { Navigate, Outlet } from "react-router-dom";
import { useSessao } from "@/shared/contexts/SessaoContext";

function Carregando() {
  return (
    <div className="spa-carregando" role="status">
      Carregando…
    </div>
  );
}

/** Rotas do app: exigem sessão do Supabase Auth. */
export function RotaProtegida() {
  const { sessao, carregando } = useSessao();
  if (carregando) return <Carregando />;
  if (!sessao) return <Navigate to="/entrar" replace />;
  return <Outlet />;
}

/** Rotas de autenticação: quem já entrou vai para o início. */
export function RotaPublica() {
  const { sessao, carregando } = useSessao();
  if (carregando) return <Carregando />;
  if (sessao) return <Navigate to="/" replace />;
  return <Outlet />;
}
