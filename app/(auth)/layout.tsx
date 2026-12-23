import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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
          <div className="lv-auth__aside-copy">
            <Link href="/site" className="lv-auth__brand" aria-label="Lavô — voltar ao site">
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
              <p>Estofados e ar-condicionado: clientes, orçamentos, agenda e serviços em um só lugar.</p>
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
            <Link href="/site">
              Voltar ao site <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="lv-auth__card">{children}</div>

          <p className="lv-auth__foot">
            © {new Date().getFullYear()} Lavô · Feito no Brasil para quem cuida de estofados e ar-condicionado.{" "}
            <Link href="/termos" style={{ textDecoration: "underline" }}>
              Termos
            </Link>{" "}
            ·{" "}
            <Link href="/privacidade" style={{ textDecoration: "underline" }}>
              Privacidade
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
}
