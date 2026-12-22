import { expect, test } from "@playwright/test";

/**
 * Fluxo de climatização: OS com equipamento, checklist técnico, aprovação,
 * etapas e entrega. Usa o fixture local de testes e cria uma OS por execução.
 */
test.describe("climatização", () => {
  test("cria OS com checklist técnico e conclui a visita", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("marcos@lavo.com.br");
    await page.locator('input[name="password"]').fill("lavo1234");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/ordens/nova?cliente=cus_09&equipamento=eqp_07");
    await page.waitForTimeout(500);
    await expect(page.getByRole("radio", { name: "Ar-condicionado" })).toBeChecked();
    await page.getByLabel("Valor do atendimento").fill("350,00");
    await page.getByRole("button", { name: "Criar OS" }).click();

    await expect(page).toHaveURL(/\/ordens\/os_/);
    await expect(page.getByText("Checklist técnico").first()).toBeVisible();
    await expect(page.getByText("Elgin Eco Life 12.000").first()).toBeVisible();

    const boxes = page.locator("details input[type='checkbox']");
    const count = await boxes.count();
    expect(count).toBeGreaterThan(5);
    for (let index = 0; index < count; index += 1) {
      if (!(await boxes.nth(index).isChecked())) await boxes.nth(index).check();
    }
    await page.getByRole("button", { name: "Salvar checklist" }).first().click();
    await expect(page.getByText("Checklist salvo").first()).toBeVisible();

    await page.getByRole("button", { name: "Aprovar OS" }).click();
    await page.getByRole("button", { name: "Avançar para execução" }).first().click();
    await page.getByRole("button", { name: "Avançar para teste" }).first().click();
    await page.getByRole("button", { name: "Avançar para entrega" }).first().click();
    await expect(page.getByText("Pronta", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Registrar entrega" }).first().click();
    await expect(page.getByText("Entregue", { exact: true }).first()).toBeVisible();
  });
});
