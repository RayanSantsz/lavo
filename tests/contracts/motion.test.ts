// @vitest-environment node
/**
 * Contrato de movimento e efeitos (referência README-LAVO).
 * Garante que os tokens de tempo/curva, os keyframes principais, o ripple nos
 * botões e o bloco de `prefers-reduced-motion` continuem existindo no código.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const tokens = readFileSync(path.join(root, "styles/tokens.css"), "utf8");
const effects = readFileSync(path.join(root, "styles/effects.css"), "utf8");
const landing = readFileSync(path.join(root, "styles/landing.css"), "utf8");
const button = readFileSync(path.join(root, "components/ui/button.tsx"), "utf8");
const ripple = readFileSync(path.join(root, "components/ui/ripple-provider.tsx"), "utf8");
const toast = readFileSync(path.join(root, "components/ui/toast.tsx"), "utf8");

describe("tokens de movimento", () => {
  it.each([
    ["--duration-fast", "120ms"],
    ["--duration-base", "200ms"],
    ["--duration-slow", "320ms"],
    ["--duration-ripple", "600ms"],
    ["--duration-wave", "2400ms"],
    ["--ease-out", "cubic-bezier(0.22, 1, 0.36, 1)"],
    ["--ease-in-out", "cubic-bezier(0.65, 0, 0.35, 1)"],
  ])("define %s = %s", (name, value) => {
    expect(tokens).toContain(`${name}: ${value};`);
  });

  it("mantém o verde de marca #00CEC8 nos tokens de ação e destaque", () => {
    expect(tokens).toMatch(/--primary:\s*#00cec8;/i);
    expect(tokens).toMatch(/--accent-bright:\s*#00cec8;/i);
    expect(landing).toMatch(/--mint:\s*#00cec8;/i);
  });
});

describe("efeitos do Design System", () => {
  it.each([
    "lv-ripple",
    "lv-bubble",
    "lv-squeegee",
    "lv-drip",
    "lv-flow",
    "lv-theme-turn",
    "lv-toast-in",
    "lv-shine",
    "lv-drain",
    "lv-pop-center",
    "lv-slide-right",
    "lv-slide-left",
    "lv-float",
    "lv-side-wave",
    "lv-auth-wave-x",
    "lv-auth-wave-y",
    "lv-auth-bubble",
    "lv-auth-glow",
  ])("mantém o keyframe %s", (name) => {
    expect(effects + landing).toContain(`@keyframes ${name}`);
  });

  it("botões têm data-ripple, isolamento e carregamento em espuma", () => {
    expect(button).toContain('data-ripple=""');
    expect(button).toContain("overflow-hidden");
    expect(button).toContain("isolate");
    expect(button).toContain("lv-foam--btn");
    expect(button).not.toContain("Loader2");
  });

  it("o listener de ripple é delegado no documento e respeita reduced motion", () => {
    expect(ripple).toContain('closest<HTMLElement>("[data-ripple]")');
    expect(ripple).toContain("prefers-reduced-motion: reduce");
    expect(ripple).toContain('"aria-hidden"');
  });

  it("toast de erro não recebe temporizador automático", () => {
    expect(toast).toContain('tone !== "error"');
    expect(toast).toContain("MAX_TOASTS");
  });

  it("reduced motion desliga os efeitos novos", () => {
    expect(effects).toContain("@media (prefers-reduced-motion: reduce)");
    expect(landing).toContain(".lv-auth-banner__wave");
    expect(effects).toMatch(/animation:\s*none\s*!important/);
  });
});
