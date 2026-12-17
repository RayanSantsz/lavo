import { expect, test } from "@playwright/test";
import { formatPhoneBR } from "@/lib/masks";

const DEMO_EMAIL = "marcos@lavo.com.br";
const PASSWORD = "lavo1234";

test.describe("clientes", () => {
  test("criar, editar, persistir após reload e excluir", async ({ page }, testInfo) => {
    const stamp = Date.now();
    const name = `Cliente CRUD ${testInfo.project.name} ${stamp}`;
    const digits = String(stamp).slice(-8);
    const phone = `(71) 9${digits}`;
    const changedDigits = `${digits.slice(0, -1)}${(Number(digits.at(-1)) + 1) % 10}`;
    const newPhone = `(71) 9${changedDigits}`;

    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(DEMO_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Criar
    await page.goto("/clientes/novo");
    await page.getByLabel("Nome completo").fill(name);
    await page.getByLabel("Telefone").fill(phone);
    await page.locator('input[name="consent"]').check();
    await page.getByRole("button", { name: "Criar cliente" }).click();
    await expect(page).toHaveURL(/\/clientes\/(?!novo$)[^/?#]+/);
    const profilePath = new URL(page.url()).pathname;
    await expect(page.getByText(name).first()).toBeVisible();

    // Editar (espera a hidratação do formulário antes de digitar)
    await page.goto(`${profilePath}/editar`);
    const phoneInput = page.getByLabel("Telefone");
    await expect(phoneInput).toHaveValue(formatPhoneBR(phone));
    await phoneInput.fill(newPhone);
    await expect(phoneInput).toHaveValue(formatPhoneBR(newPhone));
    await page.locator('input[name="consent"]').uncheck();
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page).toHaveURL(new RegExp(`${profilePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\?(criado|salvo)=1`));
    await page.reload();
    await expect(page.getByText(formatPhoneBR(newPhone)).first()).toBeVisible();
    await expect(page.getByText("Sem consentimento registrado")).toBeVisible();

    // Excluir
    await page.getByRole("button", { name: "Excluir", exact: true }).first().click();
    await page.getByRole("button", { name: "Excluir cliente" }).click();
    await expect(page).toHaveURL(/\/clientes(\?|$)/);
    await expect(page.getByText(name)).toHaveCount(0);
  });
});
