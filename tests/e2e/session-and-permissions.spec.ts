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
});
