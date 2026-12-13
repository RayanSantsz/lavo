"use client";

import { useEffect, useRef, useState } from "react";

/**
 * LiquidLoader — a one-per-session liquid curtain, inspired by the
 * "Three Liquid loader" Framer component. Water rises with a rolling surface
 * until the screen is covered, then drains away. It never blocks input and
 * skips entirely for reduced motion or on later visits in the same session.
 */

const SEEN_KEY = "lavo:liquid-intro";

export function LiquidLoader() {
  const [mounted, setMounted] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let seen = false;
    try {
      seen = Boolean(window.sessionStorage.getItem(SEEN_KEY));
      if (seen) return;
    } catch {
      // Navegador com armazenamento bloqueado: mostra uma vez e segue.
    }

    started.current = true;
    setMounted(true);

    // Sem cleanup: no StrictMode o efeito roda duas vezes e o cleanup cancelaria
    // justamente os timers que tiram a cortina. A cortina não bloqueia input.
    window.setTimeout(() => setDone(true), 1020);
    window.setTimeout(() => {
      setMounted(false);
      try {
        window.sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        // Sem armazenamento: o intro pode repetir, sem quebrar a página.
      }
    }, 1700);
  }, []);

  if (!mounted) return null;

  return (
    <div className="lv-loader" data-done={done} aria-hidden="true">
      <div className="lv-loader__brand">
        <img src="/brand/lavo-mark.png" alt="" width={46} height={46} />
        <span>Lavô</span>
      </div>

      <div className="lv-loader__pool">
        <svg className="lv-loader__wave lv-loader__wave--back" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path d="M0 64C180 18 360 108 540 72S900 8 1080 44s300 46 360 26v50H0Z" />
        </svg>
        <svg className="lv-loader__wave lv-loader__wave--mid" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path d="M0 72C150 36 330 96 510 68s330-58 510-22 300 52 420 24v50H0Z" />
        </svg>
        <svg className="lv-loader__wave lv-loader__wave--front" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path d="M0 80C190 44 370 110 560 78s320-50 500-18 280 42 380 18v42H0Z" />
        </svg>
      </div>
    </div>
  );
}
