import { expect, test } from "@playwright/test";

/**
 * Fluxo crítico do Lavô: entrar -> cliente -> orçamento -> link público ->
 * aprovação -> OS -> etapas -> entrega.
 *
 * A base é o seed de demonstração (tenant Lavô Serviços). O teste cria um
 * cliente novo por execução; rode `npm run db:seed` para limpar a base.
 */

const DEMO_EMAIL = "marcos@lavo.com.br";

test.describe("autenticação", () => {
  test("senha errada mostra erro sem entrar", async ({ page }) => {
    await page.goto("/entrar");

    await page.getByLabel("E-mail").fill(`nao-existe-${Date.now()}@lavo.com.br`);
    await page.locator('input[name="password"]').fill("senha-errada-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();

    await expect(page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos" })).toBeVisible();
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("login demo leva ao dashboard", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByRole("button", { name: /Entrar como demo/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible();
    await expect(page.getByText("Visão geral")).toBeVisible();
    await expect(page.getByText("Atendimentos hoje")).toBeVisible();
  });
});

test.describe("fluxo crítico: cliente → orçamento → OS → entrega", () => {
  test("percorre a jornada completa com aprovação pelo link público", async ({ page }, testInfo) => {
    const stamp = Date.now();
    const customerName = `Ana QA ${testInfo.project.name} ${stamp}`;
    const customerPhone = `(71) 9${String(stamp).slice(-8)}`;

    // 1. Entrar com a demonstração
    await page.goto("/entrar");
    await page.getByRole("button", { name: /Entrar como demo/i }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible();

    // 2. Novo cliente
    await page.goto("/clientes");
    await expect(page.getByRole("heading", { level: 1, name: /Clientes/ })).toBeVisible();
    await page.getByRole("link", { name: "Novo cliente" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Novo cliente" })).toBeVisible();

    await page.getByLabel("Nome completo").fill(customerName);
    await page.getByLabel("Telefone").fill(customerPhone);
    await page.getByLabel("E-mail").fill(`qa-${stamp}@exemplo.com.br`);
    await page.locator('input[name="consent"]').check();
    await page.getByRole("button", { name: "Criar cliente" }).click();

    await expect(page).toHaveURL(/\/clientes\/(?!novo$)[^/?#]+/);
    await expect(page.getByText(customerName).first()).toBeVisible();

    // 3. Novo orçamento para o cliente
    await page.goto("/orcamentos/novo");
    await page.waitForTimeout(400);
    const customerSelect = page.getByLabel("Cliente", { exact: true });
    await customerSelect.selectOption({ label: customerName });
    await expect(customerSelect).toHaveValue(/.+/);
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: "Adicionar item" }).click();
    await page.getByRole("menuitem").first().click();
    await expect(page.getByRole("textbox", { name: /Valor unitário do item 1/ })).toHaveValue("180,00");

    await page.getByRole("button", { name: "Adicionar observação" }).click();
    await page.getByLabel("Observações do orçamento").fill(`Gerado pelo fluxo crítico ${stamp}`);

    await page.getByRole("button", { name: "Enviar pelo WhatsApp" }).click();
    await expect(page).toHaveURL(/\/orcamentos\/(?!novo$)[^/?#]+/);
    await expect(page.getByText("Enviado", { exact: true }).first()).toBeVisible();
    const quotePath = new URL(page.url()).pathname;

    // 4. Link público e aprovação sem sessão
    const linkText = await page.getByText(/\/orcamento\/[A-Za-z0-9_-]{10,}/).first().innerText();
    const publicPath = linkText.match(/\/orcamento\/[A-Za-z0-9_-]+/)?.[0];
    expect(publicPath, "link público deve aparecer no detalhe").toBeTruthy();

    await page.goto(publicPath!);
    await expect(page.getByRole("heading", { level: 1, name: /ORC-\d+/ })).toBeVisible();
    await page.getByRole("button", { name: "Aprovar orçamento" }).click();
    await page.getByRole("button", { name: "Confirmar aprovação" }).click();
    await expect(page.getByText(/Orçamento aprovado/)).toBeVisible();

    // 5. Orçamento aprovado -> abrir a OS gerada
    await page.goto(quotePath);
    await expect(page.getByText("Aprovado", { exact: true }).first()).toBeVisible();
    await page.getByRole("link", { name: "Abrir OS" }).click();
    await expect(page).toHaveURL(/\/ordens\/[^/?#]+/);

    // 6. Avançar etapas até pronta (lavagem: higienização -> secagem -> entrega)
    await page.getByRole("button", { name: "Avançar para Higienização" }).click();
    await expect(page.getByText("Em lavagem", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Avançar para Secagem" }).click();
    await page.getByRole("button", { name: "Avançar para Entrega" }).click();
    await expect(page.getByText("Pronta", { exact: true }).first()).toBeVisible();

    // 7. Entrega
    await page.getByRole("button", { name: "Registrar entrega" }).click();
    await expect(page.getByText("Entregue", { exact: true }).first()).toBeVisible();
  });
});
