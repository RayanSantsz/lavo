import type { Metadata } from "next";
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

export const metadata: Metadata = {
  title: "Lavô — gestão para quem lava, reforma e entrega estofados",
  description:
    "Orçamento, agenda, ordens de serviço, fotos, estoque e financeiro em um só lugar. O sistema de gestão feito para empresas de higienização e reforma de estofados.",
  openGraph: {
    title: "Lavô — gestão para quem cuida de estofados",
    description: "Do orçamento à entrega, sem caderno e sem planilha.",
    type: "website",
  },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${baloo.variable} ${onest.variable} lv`}>{children}</div>;
}
