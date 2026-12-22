/**
 * Login manual de apoio ao desenvolvimento local (fixture em .data).
 * Uso: node scripts/debug-login.mjs
 */
import { chromium } from "@playwright/test";

const base = process.env.DEBUG_BASE_URL || "http://localhost:3001";
const p = await chromium.launch().then((b) => b.newPage());
await p.goto(`${base}/entrar`);
await p.getByLabel("E-mail").fill(process.env.QA_EMAIL || "marcos@lavo.com.br");
await p.locator('input[name="password"]').fill(process.env.QA_PASSWORD || "lavo1234");
await p.getByRole("button", { name: "Entrar", exact: true }).click();
await p.waitForURL((u) => !u.pathname.includes("entrar"), { timeout: 60000 });
console.log("Login OK:", p.url());
await p.context().browser()?.close();
