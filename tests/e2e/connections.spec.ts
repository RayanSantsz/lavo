import { expect, test } from "@playwright/test";

const DEMO_EMAIL = "marcos@lavo.com.br";
const PASSWORD = "lavo1234";

test.describe("conexões internas", () => {
  test("health, busca, CSV e validação de CEP/CNPJ respondem", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(DEMO_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible();

    const health = await page.request.get("/api/health");
    expect(health.status()).toBe(200);
    expect((await health.json()).status).toBe("ok");

    const search = await page.request.get("/api/search?q=ana");
    expect(search.status()).toBe(200);
    const searchBody = await search.json();
    expect(Array.isArray(searchBody.customers)).toBe(true);
    expect(Array.isArray(searchBody.quotes)).toBe(true);
    expect(Array.isArray(searchBody.orders)).toBe(true);

    const csv = await page.request.get("/api/relatorios/csv");
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const csvBody = await csv.text();
    expect(csvBody).toContain("OS;Cliente;Status");

    const cep = await page.request.get("/api/cep?cep=123");
    expect(cep.status()).toBe(400);

    const cnpj = await page.request.get("/api/cnpj?cnpj=123");
    expect(cnpj.status()).toBe(400);
  });

  test("busca e CSV exigem sessão", async ({ request }) => {
    const search = await request.get("/api/search?q=ana");
    expect(search.status()).toBe(401);

    const csv = await request.get("/api/relatorios/csv");
    expect(csv.status()).toBe(401);
  });
});
