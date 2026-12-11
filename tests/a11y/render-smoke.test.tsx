/**
 * Smoke de renderização em jsdom: prova que o ambiente de teste (jsdom + React 19
 * + alias @) funciona e que o Badge expõe texto e esconde o ponto decorativo.
 * Não usa axe (pacote indisponível) nem snapshot frágil de classe.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Badge, QuoteStatusBadge, StatusBadge } from "@/components/ui/badge";

describe("Badge", () => {
  it("expõe o texto e esconde o indicador visual", () => {
    const html = renderToStaticMarkup(<Badge tone="success">Pago</Badge>);
    expect(html).toContain("Pago");
    expect(html).toContain('aria-hidden="true"');
  });

  it("StatusBadge rotula o status e aceita prefixo para leitor de tela", () => {
    const html = renderToStaticMarkup(<StatusBadge status="atrasada" withSrLabel />);
    expect(html).toContain("Atrasada");
    expect(html).toContain("Status");
    expect(html).toContain("sr-only");
  });

  it("QuoteStatusBadge mostra o rótulo em pt-BR", () => {
    expect(renderToStaticMarkup(<QuoteStatusBadge status="aprovado" />)).toContain("Aprovado");
    expect(renderToStaticMarkup(<QuoteStatusBadge status="expirado" />)).toContain("Expirado");
  });
});
