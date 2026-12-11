import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const OUT = "public/landing";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(20000);

async function hideDev() {
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} *{scrollbar-width:none} *::-webkit-scrollbar{display:none}" });
}
async function shot(name) {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
async function go(path, name) {
  try {
    await page.goto(`http://localhost:3001${path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await hideDev();
    await shot(name);
    console.log("ok", name);
  } catch (error) {
    console.log("skip", name, String(error).slice(0, 120));
  }
}

await page.goto("http://localhost:3001/entrar", { waitUntil: "domcontentloaded" });
await page.getByLabel("E-mail").fill("marcos@lavo.com.br");
await page.locator('input[name="password"]').fill("lavo1234");
await page.getByRole("button", { name: "Entrar", exact: true }).click();
await page.waitForURL("http://localhost:3001/", { timeout: 30000 });
await page.waitForTimeout(1200);
await hideDev();
await shot("app-dashboard");

await go("/agenda", "app-agenda");
await go("/orcamentos/novo", "app-orcamento");
await go("/ordens/os_2107", "app-os-reforma");
await go("/financeiro", "app-financeiro");
await go("/clientes/cus_05", "app-cliente");
await go("/assinatura", "app-planos");
await go("/estoque", "app-estoque");
await go("/entregas", "app-entregas");
await go("/relatorios", "app-relatorios");

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
mobile.setDefaultTimeout(20000);
await mobile.goto("http://localhost:3001/entrar", { waitUntil: "domcontentloaded" });
await mobile.getByLabel("E-mail").fill("marcos@lavo.com.br");
await mobile.locator('input[name="password"]').fill("lavo1234");
await mobile.getByRole("button", { name: "Entrar", exact: true }).click();
await mobile.waitForURL("http://localhost:3001/", { timeout: 30000 });
await mobile.goto("http://localhost:3001/ordens/os_2105", { waitUntil: "domcontentloaded" });
await mobile.addStyleTag({ content: "nextjs-portal{display:none!important}" });
await mobile.waitForTimeout(1200);
await mobile.screenshot({ path: `${OUT}/app-mobile-os.png` });

await browser.close();
console.log("done");

