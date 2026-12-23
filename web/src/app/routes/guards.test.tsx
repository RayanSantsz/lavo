// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { RotaProtegida, RotaPublica } from "./guards";
import { useSessao, type SessaoValor } from "@/shared/contexts/sessao";

vi.mock("@/shared/contexts/sessao", () => ({ useSessao: vi.fn() }));
const sessaoMock = vi.mocked(useSessao);

function sessao(valor: Partial<SessaoValor>): SessaoValor {
  return {
    sessao: null,
    carregando: false,
    sair: vi.fn(async () => undefined),
    ...valor,
  };
}

function renderRotas(rotaProtegida: boolean) {
  return render(
    <MemoryRouter initialEntries={["/app"]}>
      <Routes>
        <Route path="/entrar" element={<div>Página de login</div>} />
        <Route path="/" element={<div>Início público</div>} />
        {rotaProtegida ? (
          <Route element={<RotaProtegida />}>
            <Route path="/app" element={<div>Conteúdo protegido</div>} />
          </Route>
        ) : (
          <Route element={<RotaPublica />}>
            <Route path="/app" element={<div>Conteúdo público</div>} />
          </Route>
        )}
      </Routes>
    </MemoryRouter>,
  );
}

describe("guards de rota da SPA", () => {
  it("RotaProtegida mostra carregando enquanto a sessão é resolvida", () => {
    sessaoMock.mockReturnValue(sessao({ carregando: true }));
    renderRotas(true);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
  });

  it("RotaProtegida sem sessão redireciona para o login", () => {
    sessaoMock.mockReturnValue(sessao({ carregando: false, sessao: null }));
    renderRotas(true);
    expect(screen.getByText("Página de login")).toBeInTheDocument();
    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
  });

  it("RotaProtegida com sessão libera a rota", () => {
    sessaoMock.mockReturnValue(
      sessao({ carregando: false, sessao: { access_token: "tok" } as Session }),
    );
    renderRotas(true);
    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("RotaPublica sem sessão libera o login", () => {
    sessaoMock.mockReturnValue(sessao({ carregando: false, sessao: null }));
    renderRotas(false);
    expect(screen.getByText("Conteúdo público")).toBeInTheDocument();
  });

  it("RotaPublica com sessão manda quem já entrou para o início", () => {
    sessaoMock.mockReturnValue(
      sessao({ carregando: false, sessao: { access_token: "tok" } as Session }),
    );
    renderRotas(false);
    expect(screen.getByText("Início público")).toBeInTheDocument();
    expect(screen.queryByText("Conteúdo público")).not.toBeInTheDocument();
  });
});
