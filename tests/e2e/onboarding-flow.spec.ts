import { expect, test } from "@playwright/test";

test.describe("cadastro e onboarding", () => {
  test("escolhe ar-condicionado, cria catálogo e local do cliente", async ({ page }, testInfo) => {
    const stamp = Date.now();
    const email = `onboarding-${testInfo.project.name}-${stamp}@exemplo.com.br`;

    await page.goto("/cadastro");
    await page.getByLabel("Seu nome").fill("QA Onboarding");
    await page.getByLabel("Empresa").fill(`Clima QA ${stamp}`);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Telefone").fill("(71) 99999-1234");
    await page.getByLabel("Senha").fill("Qa!senha-123");
    await page.locator('input[name="consent"]').check();
    await page.getByRole("button", { name: "Criar conta" }).click();

    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByRole("heading", { name: "Como sua empresa trabalha?" })).toBeVisible();
    await page.locator("label.lv-onboarding__option", { hasText: "Ar-condicionado" }).click();
    await page.getByRole("button", { name: "Começar no Lavô" }).click();

    await expect(page).toHaveURL(/\/\?bem-vindo=1/);
    await expect(page.getByText("Climatização", { exact: true })).toBeVisible();
    if (testInfo.project.name !== "mobile") {
      await expect(page.getByRole("link", { name: "Equipamentos" })).toBeVisible();
    }

    await page.goto("/clientes/novo");
    await page.getByLabel("Nome completo").fill(`Cliente Clima ${stamp}`);
    await page.getByLabel("Telefone").fill("(71) 98888-1234");
    await page.getByLabel("E-mail").fill(`cliente-${stamp}@exemplo.com.br`);
    await page.getByLabel("CEP").fill("41830-000");
    await page.getByLabel("Rua / logradouro").fill("Rua QA");
    await page.getByLabel("Número").fill("100");
    await page.getByLabel("Bairro").fill("Pituba");
    await page.getByLabel("Cidade").fill("Salvador");
    await page.getByLabel("UF").fill("BA");
    await page.locator('input[name="consent"]').check();
    await page.getByRole("button", { name: "Criar cliente" }).click();
    await expect(page).toHaveURL(/\/clientes\/(?!novo)/);

    await page.goto("/equipamentos/novo");
    await expect(page.locator("select[name='siteId']")).toContainText("Endereço principal");
    await expect(page.getByText("Nenhum local cadastrado")).toHaveCount(0);
  });
});
