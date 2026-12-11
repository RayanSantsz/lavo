// @vitest-environment node
/**
 * Auditoria estática de acessibilidade — sem dependência nova (nada de axe aqui).
 * Cobre os invariantes que mais quebram na prática: landmarks nomeados,
 * `aria-current` na navegação, rótulo ligado ao campo e botão só com ícone.
 *
 * A auditoria dinâmica (axe, teclado, leitor de tela) é manual/E2E e está
 * descrita em `docs/TEST-PLAN.md` do relatório de QA.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const source = (relative: string) => readFileSync(path.join(root, relative), "utf8");

const sidebar = source("components/feature/shell/sidebar-nav.tsx");
const mobileNav = source("components/feature/shell/mobile-nav.tsx");
const topbar = source("components/feature/shell/topbar.tsx");
const appShell = source("components/feature/shell/app-shell.tsx");
const field = source("components/ui/field.tsx");
const authForms = source("components/feature/auth/auth-forms.tsx");
const layout = source("app/layout.tsx");
const globals = source("styles/globals.css");

describe("documento", () => {
  it("declara o idioma pt-BR", () => {
    expect(layout).toMatch(/<html[^>]*lang="pt-BR"/);
  });

  it("tem foco visível e área principal identificável", () => {
    expect(globals).toContain(":focus-visible");
    expect(globals).toMatch(/outline/);
    expect(appShell).toMatch(/<main[^>]*id="conteudo"/);
  });
});

describe("navegação", () => {
  it("sidebar é um landmark nomeado com aria-current na página ativa", () => {
    expect(sidebar).toContain('aria-label="Menu principal"');
    expect(sidebar).toContain('<nav aria-label="Menu principal"');
    expect(sidebar).toMatch(/aria-current=\{active \? "page" : undefined\}/);
    expect(sidebar).toContain("min-h-11"); // alvo de toque ≥ 44 px
  });

  it("navegação móvel também marca a página atual", () => {
    expect(mobileNav).toContain('aria-label="Navegação rápida"');
    expect(mobileNav).toMatch(/aria-current=\{active \? "page" : undefined\}/);
  });

  it("botões só com ícone têm nome acessível", () => {
    expect(topbar).toContain('aria-label="Abrir menu"');
    expect(topbar).toContain("aria-label={`Notificações");
    expect(topbar).toContain('aria-label="Menu do usuário"');
    expect(mobileNav).toContain('aria-label="Nova OS"');
    expect(appShell).toContain('aria-label="Fechar menu"');
  });

  it("todo ícone decorativo é escondido do leitor de tela", () => {
    // LogoMark/Logo aplicam aria-hidden internamente (verificado abaixo).
    expect(source("components/ui/logo.tsx")).toContain('aria-hidden="true"');

    const lucideIcons = (content: string) => {
      const match = content.match(/import\s*\{([^}]+)\}\s*from\s*"lucide-react"/);
      if (!match) return [];
      return (match[1] ?? "")
        .split(",")
        .map((entry) => entry.trim().split(/\s+as\s+/)[0]?.trim())
        .filter((entry): entry is string => Boolean(entry));
    };

    for (const [name, content] of [
      ["sidebar", sidebar],
      ["mobile-nav", mobileNav],
      ["topbar", topbar],
    ] as const) {
      const icons = lucideIcons(content);
      expect(icons.length, `${name} deveria importar ícones Lucide`).toBeGreaterThan(0);
      for (const icon of icons) {
        const tags = content.match(new RegExp(`<${icon}\\b[^>]*>`, "g")) ?? [];
        for (const tag of tags) {
          // Ícone passado como prop (`icon={<Settings />}`) é embrulhado pelo
          // componente pai; aqui só auditamos o SVG que a tela renderiza direto.
          if (!tag.includes("className")) continue;
          expect(tag, `${name}: ${icon} sem aria-hidden`).toContain("aria-hidden");
        }
      }
    }
  });
});

describe("campos de formulário", () => {
  it("FieldShell liga label ao input e anuncia erro", () => {
    expect(field).toContain("htmlFor={id}");
    expect(field).toContain("aria-describedby={describedBy}");
    expect(field).toContain("aria-invalid={invalid || undefined}");
    expect(field).toContain('role="alert"');
    expect(field).toContain("sr-only");
  });

  it("login tem rótulos explícitos e erro em live region", () => {
    expect(authForms).toContain('label="E-mail"');
    expect(authForms).toContain('label="Senha"');
    expect(authForms).toContain("autoComplete=\"email\"");
    expect(authForms).toContain("autoComplete=\"current-password\"");
    expect(authForms).toMatch(/role="alert"/);
    expect(authForms).toContain('aria-label={visible ? "Ocultar senha" : "Mostrar senha"}');
  });

  it("cadastro exige consentimento com texto acessível", () => {
    expect(authForms).toContain("LGPD");
    expect(authForms).toContain('type="checkbox"');
    expect(authForms).toContain("required");
  });
});
