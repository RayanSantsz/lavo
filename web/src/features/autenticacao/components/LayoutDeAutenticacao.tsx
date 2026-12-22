import { ArrowUpRight } from "lucide-react";
import { Link, Outlet } from "react-router-dom";

/** Mesmo layout aprovado de /entrar no app Next, agora em React Router + CSS do Lavô. */
export function LayoutDeAutenticacao() {
  return (
    <div className="lv lv-auth">
      <div className="lv-auth__grid">
        <aside className="lv-auth__aside">
          <div className="lv-auth__aside-copy">
            <Link to="/site" className="lv-auth__brand" aria-label="Lavô — voltar ao site">
              <img src="/brand/lavo-mark.png" alt="" width={38} height={38} />
              <span>Lavô</span>
            </Link>

            <div className="lv-auth__pitch">
              <p className="lv-eyebrow">Gestão de estofados e ar-condicionado</p>
              <p className="lv-auth__display">
                Sua operação em ordem.
                <br />
                Do primeiro contato
                <br />
                à <span>entrega.</span>
              </p>
              <p>
                Estofados e ar-condicionado: clientes, orçamentos, agenda e serviços em um só
                lugar.
              </p>
            </div>
          </div>

          <figure className="lv-auth__photo">
            <img
              src="/landing/auth-lounge.jpg"
              alt="Sala aconchegante com sofá claro e ar-condicionado instalado"
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
            <figcaption>
              <span className="lv-auth__photo-bar" aria-hidden="true" />
              Feito para equipes que fazem acontecer.
            </figcaption>
          </figure>
        </aside>

        <main id="conteudo" className="lv-auth__main">
          <div className="lv-auth__top">
            <Link to="/site">
              Voltar ao site <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="lv-auth__card">
            <Outlet />
          </div>

          <p className="lv-auth__foot">
            © {new Date().getFullYear()} Lavô · Feito no Brasil para quem cuida de estofados e
            ar-condicionado.{" "}
            <Link to="/termos" style={{ textDecoration: "underline" }}>
              Termos
            </Link>{" "}
            ·{" "}
            <Link to="/privacidade" style={{ textDecoration: "underline" }}>
              Privacidade
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
}
