import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "lavo1234";

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("sessão e permissões", () => {
  test("logout encerra a sessão e o painel volta para o login", async ({ page }) => {
    await login(page, "marcos@lavo.com.br");

    await page.getByRole("button", { name: "Menu do usuário" }).click();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar/);

    await page.goto("/");
    // Visitante na raiz vê a landing; rota protegida manda para o login.
    await expect(page.getByRole("link", { name: "Começar grátis" }).first()).toBeVisible();
    await page.goto("/financeiro");
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("técnico não vê o financeiro e é devolvido ao painel na URL direta", async ({ page }) => {
    await login(page, "rafael@lavo.com.br");

    await expect(page.getByRole("link", { name: "Financeiro" })).toHaveCount(0);

    await page.goto("/financeiro");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Financeiro e materiais/ })).toHaveCount(0);

    const exported = await page.request.get("/api/clientes/cus_1/exportar");
    expect(exported.status()).toBe(403);
  });

  test("técnico só lê as próprias OS, clientes, orçamentos e fotos (sem token/PDF)", async ({ page }) => {
    await login(page, "rafael@lavo.com.br");

    // Painel sem valores nem pendência financeira; busca não acha OS de outra pessoa.
    await page.goto("/");
    await expect(page.getByText("Pagamentos em atraso")).toHaveCount(0);
    const search = await page.request.get("/api/search?q=2104");
    expect(search.status()).toBe(200);
    const payload = (await search.json()) as { orders: Array<{ id: string }> };
    expect(payload.orders.some((order) => order.id === "os_2104")).toBe(false);

    // OS própria abre; OS atribuída à atendente responde 404.
    const ownOrder = await page.goto("/ordens/os_2101");
    expect(ownOrder?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Contas a receber" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Ordem de serviço #2101/ })).toBeVisible();
    const otherOrder = await page.goto("/ordens/os_2104");
    expect(otherOrder?.status()).toBe(404);

    // Orçamento ligado à OS própria abre sem link público e sem botão de PDF.
    const ownQuote = await page.goto("/orcamentos/qte_1001");
    expect(ownQuote?.status()).toBe(200);
    await expect(page.getByRole("link", { name: "PDF" })).toHaveCount(0);
    await expect(page.getByText(/\/orcamento\/[A-Za-z0-9_-]{10,}/)).toHaveCount(0);
    const otherQuote = await page.goto("/orcamentos/qte_1004");
    expect(otherQuote?.status()).toBe(404);
    const pdf = await page.goto("/orcamentos/qte_1001/pdf");
    expect(pdf?.status()).toBe(404);
  });
});
