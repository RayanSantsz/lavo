"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LiquidDripCanvas } from "@/components/landing/liquid-drip-canvas";

const LINKS = [
  { href: "#produto", label: "Produto" },
  { href: "#recursos", label: "Recursos" },
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#planos", label: "Planos" },
  { href: "#historias", label: "Histórias" },
  { href: "#faq", label: "Perguntas" },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () =>
      setShown(window.innerWidth <= 900 || window.scrollY > window.innerHeight * 0.82);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const behind = [
      document.querySelector("header.lv-nav"),
      document.querySelector("main"),
      document.querySelector("footer"),
    ].filter((element): element is HTMLElement => Boolean(element));
    behind.forEach((element) => element.toggleAttribute("inert", open));

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
        return;
      }
      if (event.key !== "Tab" || !open) return;
      const menu = document.getElementById("lv-menu");
      const focusables = Array.from(menu?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    const timer = open ? window.setTimeout(() => document.querySelector<HTMLElement>("#lv-menu a")?.focus(), 60) : 0;
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      behind.forEach((element) => element.removeAttribute("inert"));
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function closeMenu() {
    setOpen(false);
    window.setTimeout(() => menuButtonRef.current?.focus(), 80);
  }

  return (
    <>
      <header className="lv-nav" data-show={shown} inert={!shown}>
        <a className="lv-brand" href="#topo" aria-label="Lavô — início">
          <img src="/brand/lavo-mark.png" alt="" width={30} height={30} />
          <span>Lavô</span>
        </a>

        <nav className="lv-nav__links" aria-label="Navegação principal">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="lv-nav__actions">
          <a className="lv-nav__enter" href="/entrar">
            Entrar
          </a>
          <a className="lv-btn lv-btn--mint" href="/cadastro">
            Começar grátis
          </a>
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          className="lv-menu-btn"
          aria-expanded={open}
          aria-controls="lv-menu"
          aria-label="Abrir menu"
          onClick={() => setOpen(true)}
        >
          <span className="lv-menu-btn__bars" aria-hidden="true">
            <i />
            <i />
          </span>
          <span className="lv-menu-btn__label">Menu</span>
        </button>
      </header>

      <div className="lv-menu" id="lv-menu" data-open={open} aria-hidden={!open} inert={!open}>
        <LiquidDripCanvas active={open} className="lv-menu__liquid" intensity={1} />
        <span className="lv-splash" aria-hidden="true" />
        <div className="lv-menu__top">
          <a className="lv-brand" href="#topo" onClick={() => setOpen(false)} aria-label="Lavô — início">
            <img src="/brand/lavo-mark.png" alt="" width={30} height={30} />
            <span>Lavô</span>
          </a>
          <button type="button" className="lv-menu__close" onClick={closeMenu} aria-label="Fechar menu">
            ✕
          </button>
        </div>

        <nav className="lv-menu__list" aria-label="Navegação mobile">
          {[...LINKS, { href: "#contato", label: "Contato" }].map((link, index) => (
            <a
              key={link.href}
              href={link.href}
              style={{ "--i": index } as CSSProperties}
              onClick={() => setOpen(false)}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="lv-menu__foot">
          <a href="mailto:contato@lavoservicos.com.br">contato@lavoservicos.com.br</a>
          <span>Salvador · Brasil</span>
          <a href="/entrar">Entrar no app ↗</a>
          <a className="lv-btn lv-btn--mint" href="/cadastro">
            Começar grátis
          </a>
        </div>
      </div>
    </>
  );
}
