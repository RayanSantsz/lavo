"use client";

import { useEffect } from "react";

/**
 * Ripple de água global: todo elemento com `data-ripple` recebe a ondulação
 * no pointerdown. O listener é delegado uma única vez no documento, respeita
 * `prefers-reduced-motion` e ignora botões desabilitados.
 */
export function RippleProvider() {
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      if (reduce?.matches) return;

      const target = event.target instanceof Element ? event.target : null;
      const host = target?.closest<HTMLElement>("[data-ripple]");
      if (!host) return;
      if (host.hasAttribute("disabled") || host.getAttribute("aria-disabled") === "true") return;

      const rect = host.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.2;
      const ripple = document.createElement("span");
      ripple.className = "lv-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      host.appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
    }

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  return null;
}
