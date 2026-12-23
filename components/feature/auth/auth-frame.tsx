"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";

function titleFor(pathname: string): ReactNode {
  if (pathname.startsWith("/cadastro")) {
    return (
      <>
        Sua operação
        <br />
        começa a fluir
      </>
    );
  }
  if (pathname.startsWith("/recuperar")) {
    return (
      <>
        Recupere
        <br />
        seu acesso
      </>
    );
  }
  if (pathname.startsWith("/onboarding")) {
    return (
      <>
        Sua operação
        <br />
        em ordem
      </>
    );
  }
  return (
    <>
      Bom te ver
      <br />
      de novo
    </>
  );
}

/** Autenticação em cartão único: banner de marca + painel do formulário, com ondas e bolhas. */
export function AuthFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="lv lv-auth lv-auth-page">
      <div className="lv-auth-page__top">
        <Link href="/site" className="lv-auth-page__back">
          Voltar ao site <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
        <ThemeToggle className="lv-auth-page__tema" />
      </div>

      <main className="lv-auth-card">
        <header className="lv-auth-banner">
          <span className="lv-auth-banner__bubble lv-auth-banner__bubble--1" aria-hidden="true" />
          <span className="lv-auth-banner__bubble lv-auth-banner__bubble--2" aria-hidden="true" />
          <span className="lv-auth-banner__bubble lv-auth-banner__bubble--3" aria-hidden="true" />
          <span className="lv-auth-banner__bubble lv-auth-banner__bubble--4" aria-hidden="true" />
          <div className="lv-auth-banner__brand">
            <img
              src="/brand/lavo-mark.png"
              alt=""
              width={34}
              height={40}
              className="lv-auth-banner__mark"
              decoding="async"
            />
            <span>Lavô</span>
          </div>
          <h1 className="lv-auth-banner__title">{titleFor(pathname)}</h1>
          <svg
            className="lv-auth-banner__wave lv-auth-banner__wave--horizontal"
            viewBox="0 0 1200 40"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0 20 C60 4 130 4 200 20 S340 36 400 20 C460 4 530 4 600 20 S740 36 800 20 C860 4 930 4 1000 20 S1140 36 1200 20 V40 H0 Z" />
          </svg>
          <svg
            className="lv-auth-banner__wave lv-auth-banner__wave--vertical"
            viewBox="0 0 40 1200"
            aria-hidden="true"
          >
            <path d="M20 0 C4 60 4 130 20 200 S36 340 20 400 C4 460 4 530 20 600 S36 740 20 800 C4 860 4 930 20 1000 S36 1140 20 1200 H40 V0 Z" />
          </svg>
        </header>
        <section className="lv-auth-panel">{children}</section>
      </main>

      <p className="lv-auth-page__foot">
        © {new Date().getFullYear()} Lavô · Feito no Brasil para quem cuida de estofados e ar-condicionado.{" "}
        <Link href="/termos">Termos</Link> · <Link href="/privacidade">Privacidade</Link>
      </p>
    </div>
  );
}
