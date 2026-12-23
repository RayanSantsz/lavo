// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaginaEntrar } from "./PaginaEntrar";
import { entrar } from "@/features/autenticacao/services/autenticacaoService";

vi.mock("@/features/autenticacao/services/autenticacaoService", () => ({
  entrar: vi.fn(),
}));
const entrarMock = vi.mocked(entrar);

function renderPagina() {
  return render(
    <MemoryRouter initialEntries={["/entrar"]}>
      <Routes>
        <Route path="/entrar" element={<PaginaEntrar />} />
        <Route path="/" element={<div>Início autenticado</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Página de entrar da SPA", () => {
  beforeEach(() => {
    entrarMock.mockReset();
  });

  it("tem um único h1 e alterna a visibilidade da senha pelo olho", async () => {
    const user = userEvent.setup();
    renderPagina();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Entre na sua conta" })).toBeInTheDocument();

    const senha = screen.getByLabelText("Senha");
    expect(senha).toHaveAttribute("type", "password");
    const olho = screen.getByRole("button", { name: "Mostrar senha" });
    expect(olho).toHaveClass("lv-auth__eye");

    await user.click(olho);
    expect(senha).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Ocultar senha" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ocultar senha" }));
    expect(senha).toHaveAttribute("type", "password");
  });

  it("mostra erros de validação e não chama o serviço", async () => {
    const user = userEvent.setup();
    renderPagina();

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByText("Informe um e-mail válido.")).toBeInTheDocument();
    expect(screen.getByText("A senha deve ter pelo menos 6 caracteres.")).toBeInTheDocument();
    expect(entrarMock).not.toHaveBeenCalled();
  });

  it("entra e navega para o início", async () => {
    const user = userEvent.setup();
    entrarMock.mockResolvedValueOnce();
    renderPagina();

    await user.type(screen.getByLabelText("E-mail"), "ana@lavo.com.br");
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() =>
      expect(entrarMock).toHaveBeenCalledWith({ email: "ana@lavo.com.br", senha: "segredo123" }),
    );
    expect(await screen.findByText("Início autenticado")).toBeInTheDocument();
  });

  it("mostra o erro do serviço em alerta acessível", async () => {
    const user = userEvent.setup();
    entrarMock.mockRejectedValueOnce(new Error("E-mail ou senha inválidos."));
    renderPagina();

    await user.type(screen.getByLabelText("E-mail"), "ana@lavo.com.br");
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("E-mail ou senha inválidos.");
    expect(screen.queryByText("Início autenticado")).not.toBeInTheDocument();
  });
});
