// @vitest-environment node
/**
 * Contrato de UX do shell e da autenticação.
 * Protege: formulários controlados (não apagam dados no erro), sidebar sem
 * scrollbar visível, topbar fixa e 404 real (sem loading.tsx de segmento).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const source = (relative: string) => readFileSync(path.join(root, relative), "utf8");

const authForms = source("components/feature/auth/auth-forms.tsx");
const authAction = source("server/actions/auth.ts");
const sidebar = source("components/feature/shell/sidebar-nav.tsx");
const topbar = source("components/feature/shell/topbar.tsx");
const appShell = source("components/feature/shell/app-shell.tsx");
const mobileNav = source("components/feature/shell/mobile-nav.tsx");
const effects = source("styles/effects.css");

describe("formulários de acesso preservam dados", () => {
  it("não usa o reset nativo do form action; envia em transição manual", () => {
    expect(authForms).not.toContain("useActionState");
    expect(authForms).toContain("useTransition");
    expect(authForms).toContain("onSubmit={handleSubmit}");
    expect(authForms).toContain("event.preventDefault()");
  });

  it("campos e consentimento são controlados e exibem erro no próprio campo", () => {
    expect(authForms).toMatch(/value=\{values\.email\}/);
    expect(authForms).toMatch(/checked=\{consent\}/);
    expect(authForms).toContain("aria-invalid={error ? true : undefined}");
    expect(authForms).toMatch(/id=\{`\$\{name\}-erro`\} className="lv-auth__field-error" role="alert"/);
  });

  it("e-mail já cadastrado vira erro do campo e-mail, não erro genérico", () => {
    expect(authAction).toContain("fieldErrors: { email:");
  });
});

describe("shell e navegação", () => {
  it("topbar fica fixa no scroll", () => {
    expect(topbar).toMatch(/<header[^>]*sticky top-0 z-sticky/);
  });

  it("sidebar compacta sem scrollbar visível e com altura calculada", () => {
    expect(sidebar).toContain("lv-side-nav");
    expect(sidebar).not.toContain("sidebar-scroll");
    expect(effects).toMatch(/--side-item-h:\s*clamp\(/);
    expect(effects).toMatch(/\.lv-side-nav::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
  });

  it("menu mobile devolve o foco ao gatilho ao fechar", () => {
    expect(appShell).toContain("onCloseAutoFocus={restoreMenuFocus}");
    expect(mobileNav).toContain("menuButtonRef");
  });

  it("compartilhar OS usa a URL canônica (lavô.com) e não o host do navegador", () => {
    const orderActions = source("components/feature/orders/order-actions.tsx");
    expect(orderActions).not.toContain("window.location.origin");
    expect(orderActions).toContain("publicAppUrl()");
  });

  it("não há loading.tsx de segmento que quebre o status 404", () => {
    expect(existsSync(path.join(root, "app/(app)/loading.tsx"))).toBe(false);
  });
});
