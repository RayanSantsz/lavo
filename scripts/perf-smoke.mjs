#!/usr/bin/env node
/**
 * Smoke de performance do Lavô (execução local contra build de produção).
 *
 * Mede o tempo de entrada e das rotas principais depois do login demo e, com
 * `LAVO_DB_TRACE=1` no servidor, permite contar as leituras ao banco no log.
 *
 * Uso (com `next start` rodando):
 *   node scripts/perf-smoke.mjs                 # login + rotas + landing
 *   node scripts/perf-smoke.mjs --login-only    # só login (salva a sessão)
 *   node scripts/perf-smoke.mjs --route /financeiro
 *   node scripts/perf-smoke.mjs --api "/api/search?q=ana"
 *
 * Variáveis:
 *   PERF_BASE  URL base (padrão http://localhost:3301)
 */
import { chromium, request } from "@playwright/test";
import { existsSync } from "node:fs";

const BASE = process.env.PERF_BASE || "http://localhost:3301";
const STATE = ".data/perf-state.json";
const ROUTES = [
  ["/", /Bom dia|Boa tarde|Boa noite/],
  ["/clientes", /Clientes/],
  ["/clientes/cus_12", /Perfil do cliente/],
  ["/orcamentos", /Orçamentos/],
  ["/ordens", /Ordens de serviço/],
  ["/ordens/os_2113", /Ordem de serviço/],
  ["/financeiro", /Financeiro e materiais/],
  ["/estoque", /Estoque e materiais/],
  ["/agenda", /Agenda/],
  ["/entregas", /Entregas/],
  ["/relatorios", /Relatórios/],
];

const args = process.argv.slice(2);
const loginOnly = args.includes("--login-only");
const apiArg = args.includes("--api") ? args[args.indexOf("--api") + 1] : null;
const routeArg = args.includes("--route") ? args[args.indexOf("--route") + 1] : null;

if (apiArg) {
  const context = await request.newContext({ baseURL: BASE, storageState: STATE });
  const start = Date.now();
  const response = await context.get(apiArg);
  await response.text();
  console.log(`${apiArg} status=${response.status()} time=${Date.now() - start}ms`);
  await context.dispose();
  process.exit(0);
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  storageState: routeArg && existsSync(STATE) ? STATE : undefined,
});
const page = await context.newPage();

async function login() {
  const start = Date.now();
  await page.goto(`${BASE}/entrar`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill('input[name="email"]', "marcos@lavo.com.br");
  await page.fill('input[name="password"]', "lavo1234");
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.includes("entrar"), { timeout: 60000 });
  await context.storageState({ path: STATE });
  console.log(`login ${Date.now() - start}ms`);
}

async function measure(route, selector) {
  const start = Date.now();
  await page.goto(`${BASE}${route}`, { waitUntil: "load", timeout: 120000 });
  const loaded = Date.now() - start;
  await page.getByText(selector).first().waitFor({ timeout: 30000 }).catch(() => {});
  console.log(`${route} load=${loaded}ms ready=${Date.now() - start}ms`);
}

if (routeArg) {
  const entry = ROUTES.find(([route]) => route === routeArg) ?? [routeArg, /./];
  await measure(entry[0], entry[1]);
} else {
  await login();
  if (!loginOnly) {
    for (const [route, selector] of ROUTES) await measure(route, selector);
    const start = Date.now();
    await page.goto(`${BASE}/site`, { waitUntil: "load", timeout: 120000 });
    console.log(`/site load=${Date.now() - start}ms`);
  }
}
await browser.close();
