import { LogOut } from "lucide-react";
import { useSessao } from "@/shared/contexts/SessaoContext";

export function PaginaInicio() {
  const { sessao, sair } = useSessao();
  const email = sessao?.user.email ?? "";

  return (
    <div className="spa-inicio">
      <header className="spa-inicio__top">
        <span className="spa-inicio__marca">Lavô</span>
        <div className="spa-inicio__acoes">
          <span className="spa-inicio__email">{email}</span>
          <button type="button" className="spa-inicio__sair" onClick={() => void sair()}>
            <LogOut size={15} aria-hidden="true" />
            Sair
          </button>
        </div>
      </header>

      <main id="conteudo" className="spa-inicio__conteudo">
        <p className="spa-inicio__eyebrow">Fase B — fundação</p>
        <h1>Fundação da SPA Lavô</h1>
        <p>
          Vite 8, React Router 7, TypeScript 6, TanStack Query, Supabase Auth e o CSS próprio do
          Lavô (tokens e fontes preservados). As telas de cada módulo entram na Fase D; o app Next
          segue em produção até a paridade.
        </p>
      </main>
    </div>
  );
}
