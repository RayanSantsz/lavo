import Link from "next/link";
import { ArrowUpRight, CheckCircle2, ShieldCheck, Sparkles } from "lucide-react";
import { Baloo_2, Onest } from "next/font/google";
import "@/styles/landing.css";

const baloo = Baloo_2({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-baloo",
  display: "swap",
});

const onest = Onest({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-onest",
  display: "swap",
});

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${baloo.variable} ${onest.variable} lv lv-auth`}>
      <div className="lv-auth__grid">
        <aside className="lv-auth__aside">
          <div className="lv-auth__aside-top">
            <Link href="/site" className="lv-auth__brand" aria-label="Lavô — voltar ao site">
              <img src="/brand/lavo-mark.png" alt="" width={34} height={34} />
              <span>Lavô</span>
            </Link>

            <div className="lv-auth__pitch">
              <p className="lv-eyebrow">Gestão de estofados e climatização</p>
              <p className="lv-auth__display">
                Seu sofá e seu ar voltam a ser o melhor da casa<span className="lv-dot" />
              </p>
              <p>
                Orçamento, ordem de serviço, agenda, fotos e faturamento em um só lugar. Feito para quem lava, reforma,
                higieniza e mantém ar-condicionado — no celular, no galpão ou na casa do cliente.
              </p>
            </div>

            <ul className="lv-auth__list">
              <li>
                <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />
                Orçamento enviado por WhatsApp, aprovado por link
              </li>
              <li>
                <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />
                Etapas de lavagem, reforma e climatização por item
              </li>
              <li>
                <CheckCircle2 size={16} strokeWidth={1.8} aria-hidden="true" />
                Faturamento e estoque sem planilha paralela
              </li>
            </ul>
          </div>

          <div className="lv-auth__aside-bottom">
            <figure className="lv-auth__beforeafter">
              <div>
                <img src="/landing/auth-rotina.jpg" alt="Profissional iniciando a higienização de um ambiente" loading="lazy" />
                <span>Rotina</span>
              </div>
              <div>
                <img src="/landing/auth-resultado.jpg" alt="Sala finalizada com sofá limpo" loading="lazy" />
                <span>Resultado</span>
              </div>
            </figure>
            <div className="lv-auth__aside-meta">
              <span>
                <Sparkles size={14} aria-hidden="true" />
                Dados de demonstração inclusos
              </span>
              <span>
                <ShieldCheck size={14} aria-hidden="true" />
                LGPD desde o primeiro dia
              </span>
            </div>
          </div>
        </aside>

        <main id="conteudo" className="lv-auth__main">
          <div className="lv-auth__top">
            <Link href="/site">
              Voltar ao site <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="lv-auth__card">{children}</div>

          <p className="lv-auth__foot">
            © {new Date().getFullYear()} Lavô · Feito no Brasil para quem cuida de estofados e ar-condicionado.
          </p>
        </main>
      </div>
    </div>
  );
}
