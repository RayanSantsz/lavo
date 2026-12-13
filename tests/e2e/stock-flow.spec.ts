import { expect, test } from "@playwright/test";

const DEMO_EMAIL = "marcos@lavo.com.br";
const PASSWORD = "lavo1234";

test.describe("estoque", () => {
  test("entrada de material atualiza o saldo e fica registrada", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(DEMO_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/estoque");
    await expect(page.getByRole("heading", { level: 1, name: /Estoque e materiais/ })).toBeVisible();

    const productTable = page.getByRole("table", { name: "Produtos em estoque" });
    const firstRow = productTable.getByRole("row").nth(1);
    const itemName = (await firstRow.locator("td").first().innerText()).trim();
    const balanceBefore = Number((await firstRow.locator("td").nth(2).innerText()).replace(/\./g, ""));

    await page.getByRole("button", { name: "Nova movimentação" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Movimentar estoque" })).toBeVisible();

    // O select usa a mesma ordem de `stock.items` da tabela de produtos.
    const itemSelect = dialog.getByLabel("Produto");
    await itemSelect.selectOption({ index: 1 });

    await dialog.getByLabel("Tipo").selectOption("entrada");
    await dialog.getByLabel("Quantidade").fill("1");
    await dialog.getByLabel("Motivo").fill("Entrada de teste E2E");

    await dialog.getByRole("button", { name: "Registrar" }).click();
    await expect(page.getByText("Movimentação registrada")).toBeVisible();
    await expect(dialog).toHaveCount(0);

    await page.reload();
    const rowAfter = page.getByRole("row").filter({ hasText: itemName }).first();
    const balanceAfter = Number((await rowAfter.locator("td").nth(2).innerText()).replace(/\./g, ""));

    expect(balanceAfter).toBe(balanceBefore + 1);
  });
});
