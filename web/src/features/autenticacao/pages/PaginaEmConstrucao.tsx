import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

export function PaginaEmConstrucao({ titulo, fase }: { titulo: string; fase: string }) {
  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Em migração</p>
        <h1>{titulo}</h1>
        <p>
          Esta tela entra na {fase}. Enquanto a paridade não chega, o app atual continua no ar.
        </p>
      </div>
      <Link to="/entrar" className="lv-btn lv-btn--mint lv-auth__submit">
        Voltar para entrar <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}
