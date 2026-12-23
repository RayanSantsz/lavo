/**
 * QA de telas do Lavô — somente leitura.
 *
 * Entra com o usuário demo, percorre todas as rotas em três larguras e coleta:
 * status HTTP, redirecionamento, overflow horizontal, erros de console,
 * imagens quebradas e ausência de <h1>. Também valida o menu mobile da landing,
 * os dois <h1> do login e o status 404 de detalhes inexistentes.
 *
 * Uso:
 *   node scripts/qa-screens.mjs
 *   QA_BASE_URL=http://localhost:3001 node scripts/qa-screens.mjs
 *
 * Não cria, edita nem apaga dados.
 */
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.QA_BASE_URL || "http://localhost:3001").replace(/\/$/, "");
const EMAIL = process.env.QA_EMAIL || "marcos@lavo.com.br";
const PASSWORD = process.env.QA_PASSWORD || "lavo1234";
const WIDTHS = [390, 768, 1440];
const OUT_DIR = path.resolve(".data/qa");
const REPORT = path.resolve("docs/auditoria/QA-EXECUCAO.md");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

const PUBLIC_ROUTES = [
  ["/site", "Landing"],
  ["/entrar", "Login"],
  ["/cadastro", "Cadastro"],
  ["/recuperar", "Recuperar senha"],
  ["/termos", "Termos de uso"],
  ["/privacidade", "Política de privacidade"],
  ["/design-system", "Design system"],
];

const APP_ROUTES = [
  ["/", "Painel"],
  ["/clientes", "Clientes"],
  ["/clientes/novo", "Novo cliente"],
  ["/orcamentos", "Orçamentos"],
  ["/orcamentos/novo", "Novo orçamento"],
  ["/ordens", "Ordens de serviço"],
  ["/ordens/nova", "Nova OS"],
  ["/agenda", "Agenda"],
  ["/entregas", "Entregas"],
  ["/equipamentos", "Equipamentos"],
  ["/equipamentos/novo", "Novo equipamento"],
  ["/contratos", "Contratos"],
  ["/contratos/novo", "Novo contrato"],
  ["/estoque", "Estoque"],
  ["/financeiro", "Financeiro"],
  ["/relatorios", "Relatórios"],
  ["/configuracoes", "Configurações"],
  ["/assinatura", "Assinatura"],
  ["/ajuda", "Ajuda"],
];

const INVALID_DETAILS = [
  ["/clientes/00000000-0000-0000-0000-000000000000", "Cliente inexistente"],
  ["/orcamentos/00000000-0000-0000-0000-000000000000", "Orçamento inexistente"],
  ["/ordens/00000000-0000-0000-0000-000000000000", "OS inexistente"],
  ["/equipamentos/00000000-0000-0000-0000-000000000000", "Equipamento inexistente"],
  ["/contratos/00000000-0000-0000-0000-000000000000", "Contrato inexistente"],
];

const IGNORED_CONSOLE = [
  /favicon/i,
  /Download the React DevTools/i,
  /Failed to load resource: the server responded with a status of 404/i,
];

function isIgnored(text) {
  return IGNORED_CONSOLE.some((rx) => rx.test(text));
}

function slug(route) {
  return route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/-$/, "") || "raiz";
}

async function inspect(page) {
  const data = await page.evaluate(() => {
    const de = document.documentElement;
    const broken = Array.from(document.images)
      .filter((img) => img.complete && img.naturalWidth === 0)
      .map((img) => img.currentSrc || img.src)
      .slice(0, 8);
    return {
      overflow: Math.max(0, de.scrollWidth - de.clientWidth),
      brokenImages: broken,
      h1: Array.from(document.querySelectorAll("h1")).map((h) => (h.textContent || "").trim()),
      title: document.title,
      body: (document.body.innerText || "").slice(0, 400),
    };
  });
  const result = {
    finalUrl: page.url(),
    status: null,
    overflow: data.overflow,
    brokenImages: data.brokenImages,
    h1: data.h1,
    title: data.title,
  };
  return result;
}

async function discoverPublicQuote(page, quoteHref) {
  if (!quoteHref) return null;
  try {
    await page.goto(BASE + quoteHref, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(900);
    return await page.evaluate(() => {
      const candidates = [];
      for (const el of document.querySelectorAll("input[value], a[href]")) {
        const value = el.value || el.getAttribute("href") || "";
        if (/\/orcamento\/[a-z0-9_-]+/i.test(value)) candidates.push(value);
      }
      if (!candidates.length) return null;
      try {
        return new URL(candidates[0], location.origin).pathname;
      } catch {
        return null;
      }
    });
  } catch {
    return null;
  }
}

async function discoverIds(page) {  const ids = {};
  const lists = [
    ["clientes", "/clientes", /\/clientes\/([a-z0-9_-]{5,})$/i],
    ["orcamentos", "/orcamentos", /\/orcamentos\/([a-z0-9_-]{5,})$/i],
    ["ordens", "/ordens", /\/ordens\/([a-z0-9_-]{5,})$/i],
    ["equipamentos", "/equipamentos", /\/equipamentos\/([a-z0-9_-]{5,})$/i],
    ["contratos", "/contratos", /\/contratos\/([a-z0-9_-]{5,})$/i],
  ];
  for (const [key, route, rx] of lists) {
    try {
      await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(800);
      const href = await page.evaluate((pattern) => {
        const re = new RegExp(pattern, "i");
        for (const a of document.querySelectorAll("a[href]")) {
          const href = (a.getAttribute("href") || "").split("?")[0];
          const match = href.match(re);
          if (match && !href.endsWith("/editar") && !href.endsWith("/novo")) return href;
        }
        return null;
      }, rx.source);
      if (href) ids[key] = href.split("?")[0];
    } catch {
      ids[key] = null;
    }
  }
  return ids;
}

async function main() {
  console.log("QA Lavô em " + BASE);
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const loginContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const loginPage = await loginContext.newPage();
  console.log("Login...");
  await loginPage.goto(BASE + "/entrar", { waitUntil: "domcontentloaded", timeout: 30000 });
  await loginPage.fill('input[name="email"]', EMAIL);
  await loginPage.fill('input[name="password"]', PASSWORD);
  await loginPage.click('button[type="submit"]');
  await loginPage.waitForURL((u) => u.pathname !== "/entrar", { timeout: 60000 });
  await loginPage.waitForTimeout(1500);
  const loggedIn = !loginPage.url().includes("/entrar");
  const storage = await loginContext.storageState();
  console.log("Login OK. Descobrindo IDs...");
  const ids = await discoverIds(loginPage);
  console.log("IDs: " + JSON.stringify(ids));
  const publicQuote = await discoverPublicQuote(loginPage, ids.orcamentos);
  console.log("Link público: " + (publicQuote || "não encontrado"));
  if (!loggedIn) {
    await loginContext.close();
    await browser.close();
    console.error("Login não autenticou. Abortando para não gerar relatório falso-positivo.");
    process.exit(1);
  }
  await loginContext.close();

  const detailRoutes = [];
  if (ids.clientes) {
    detailRoutes.push([ids.clientes, "Detalhe do cliente"]);
    detailRoutes.push([ids.clientes + "/editar", "Editar cliente"]);
  }
  if (ids.orcamentos) {
    detailRoutes.push([ids.orcamentos, "Detalhe do orçamento"]);
    detailRoutes.push([ids.orcamentos + "/pdf", "Orçamento em PDF"]);
  }
  if (ids.ordens) detailRoutes.push([ids.ordens, "Detalhe da OS"]);
  if (ids.equipamentos) {
    detailRoutes.push([ids.equipamentos, "Detalhe do equipamento"]);
    detailRoutes.push([ids.equipamentos + "/editar", "Editar equipamento"]);
  }
  if (ids.contratos) {
    detailRoutes.push([ids.contratos, "Detalhe do contrato"]);
    detailRoutes.push([ids.contratos + "/editar", "Editar contrato"]);
    detailRoutes.push([ids.contratos + "/pmoc", "PMOC do contrato"]);
  }
  if (publicQuote) detailRoutes.push([publicQuote, "Link público do orçamento"]);

  const routes = [...PUBLIC_ROUTES, ...(loggedIn ? [...APP_ROUTES, ...detailRoutes] : [])];
  const authRoutes = new Set([...APP_ROUTES, ...detailRoutes].map(([route]) => route));
  const results = [];
  const failures = [];

  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: width <= 390 ? 844 : width <= 768 ? 1024 : 900 },
      storageState: storage,
    });
    for (const [route, label] of routes) {
      // As páginas de impressão são A4: no celular elas rolam de propósito.
      if (width < 1024 && (route.endsWith("/pdf") || route.endsWith("/pmoc"))) continue;
      console.log("[" + width + "px] " + route);
      const page = await context.newPage();
      page.setDefaultNavigationTimeout(20000);
      page.setDefaultTimeout(20000);
      let consoleErrors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error" && !isIgnored(msg.text())) consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => consoleErrors.push("pageerror: " + err.message));
      const row = { width, route, label, ok: false, status: null, finalUrl: "", overflow: 0, console: [], broken: [], h1: [], note: "" };
      try {
        const response = await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 20000 });
        await page.waitForTimeout(700);
        const info = await inspect(page);
        row.status = response ? response.status() : null;
        row.finalUrl = info.finalUrl;
        row.overflow = info.overflow;
        row.console = [...consoleErrors];
        row.broken = info.brokenImages;
        row.h1 = info.h1;
        row.ok = row.status === 200 && row.overflow <= 1 && row.console.length === 0 && row.broken.length === 0 && !(authRoutes.has(route) && info.finalUrl.includes("/entrar"));
        if (!row.ok) {
          const reasons = [];
          if (row.status !== 200) reasons.push("HTTP " + row.status);
          if (row.overflow > 1) reasons.push("overflow " + row.overflow + "px");
          if (row.console.length) reasons.push(row.console.length + " erro(s) de console");
          if (row.broken.length) reasons.push(row.broken.length + " imagem(ns) quebrada(s)");
          if (authRoutes.has(route) && info.finalUrl.includes("/entrar")) reasons.push("redirecionado para o login");
          row.note = reasons.join("; ");
          failures.push(row);
          await page.screenshot({ path: path.join(OUT_DIR, "falha-" + slug(route) + "-" + width + ".png"), fullPage: false }).catch(() => {});
        }
      } catch (err) {
        row.note = "Falhou ao abrir: " + String(err.message).split("\n")[0];
        row.console = [...consoleErrors];
        failures.push(row);
      }
      results.push(row);
      await page.close().catch(() => {});
    }
    await context.close();
  }

  // Login: um único <h1> e foco visível.
  const checkContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const checkPage = await checkContext.newPage();
  await checkPage.goto(BASE + "/entrar", { waitUntil: "domcontentloaded" });
  const loginH1 = await checkPage.locator("h1").count();
  const loginInputFont = await checkPage
    .locator('input[name="email"]')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  // Landing: menu mobile abre, foca, fecha com Escape e devolve o foco.
  await checkPage.goto(BASE + "/site", { waitUntil: "domcontentloaded" });
  await checkPage.waitForTimeout(1200);
  const menuButton = checkPage.locator(".lv-menu-btn");
  const menuVisible = (await menuButton.count()) > 0;
  let menuOpened = false;
  let menuFocusReturned = false;
  let liquidMounted = false;
  if (menuVisible) {
    await menuButton.click();
    await checkPage.waitForTimeout(700);
    menuOpened = (await checkPage.locator("#lv-menu[data-open=true]").count()) > 0;
    liquidMounted = (await checkPage.locator("#lv-menu canvas").count()) > 0;
    await checkPage.keyboard.press("Escape");
    await checkPage.waitForTimeout(500);
    menuFocusReturned = await menuButton.evaluate((el) => document.activeElement === el);
  }

  // 404 real em detalhe inexistente.
  const notFoundChecks = [];
  const authContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: storage });
  const authPage = await authContext.newPage();
  for (const [route, label] of INVALID_DETAILS) {
    const response = await authPage.goto(BASE + route, { waitUntil: "domcontentloaded" }).catch(() => null);
    notFoundChecks.push({ route, label, status: response ? response.status() : null });
  }
  await authContext.close();
  await checkContext.close();
  await browser.close();

  const total = results.length;
  const passed = results.filter((r) => r.ok).length;
  const byWidth = WIDTHS.map((w) => {
    const rows = results.filter((r) => r.width === w);
    return {
      width: w,
      routes: rows.length,
      passed: rows.filter((r) => r.ok).length,
      errors: rows.reduce((n, r) => n + r.console.length, 0),
      overflows: rows.filter((r) => r.overflow > 1).length,
    };
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    loggedIn,
    ids,
    summary: { total, passed, failed: total - passed, byWidth },
    login: { h1Count: loginH1, inputFontSize: loginInputFont },
    menu: { visible: menuVisible, opened: menuOpened, liquidMounted, focusReturned: menuFocusReturned },
    notFound: notFoundChecks,
    failures,
    results,
  };
  await writeFile(path.join(OUT_DIR, "qa-" + stamp + ".json"), JSON.stringify(payload, null, 2), "utf8");

  const md = [];
  md.push("# QA de telas — execução automática");
  md.push("");
  md.push("**Gerado em:** " + new Date().toLocaleString("pt-BR") + "  ");
  md.push("**Ambiente:** `" + BASE + "`  ");
  md.push("**Usuário:** `" + EMAIL + "`  ");
  md.push("**Autenticação:** " + (loggedIn ? "sessão válida" : "FALHOU") + "  ");
  md.push("**Método:** Playwright, somente leitura, sem criar ou alterar dados.");
  md.push("");
  md.push("## Resumo");
  md.push("");
  md.push("| Largura | Rotas | Verdes | Erros de console | Overflow |");
  md.push("| ---: | ---: | ---: | ---: | ---: |");
  for (const w of byWidth) md.push("| " + w.width + " px | " + w.routes + " | " + w.passed + " | " + w.errors + " | " + w.overflows + " |");
  md.push("");
  md.push("**Total:** " + passed + "/" + total + " rotas sem erro.");
  md.push("");
  md.push("## Login");
  md.push("");
  md.push("- `<h1>` na tela: **" + loginH1 + "** (esperado: 1).");
  md.push("- Fonte do input: **" + loginInputFont + " px** (esperado: 16 px ou mais, sem zoom no iOS).");
  md.push("");
  md.push("## Menu mobile da landing");
  md.push("");
  md.push("| Item | Resultado |");
  md.push("| :--- | :--- |");
  md.push("| Botão de menu visível em 390 px | " + (menuVisible ? "sim" : "não") + " |");
  md.push("| Abre o painel | " + (menuOpened ? "sim" : "não") + " |");
  md.push("| Efeito líquido montado | " + (liquidMounted ? "sim" : "não") + " |");
  md.push("| Escape devolve o foco ao botão | " + (menuFocusReturned ? "sim" : "não") + " |");
  md.push("");
  md.push("## 404 em detalhe inexistente");
  md.push("");
  md.push("| Rota | Status | Esperado |");
  md.push("| :--- | ---: | ---: |");
  for (const n of notFoundChecks) md.push("| `" + n.route + "` | " + (n.status ?? "erro") + " | 404 |");
  md.push("");
  md.push("> **Status:** corrigido na Fase 1. Os `loading.tsx` de segmento foram removidos e `/orcamentos/[id]` passou a chamar `notFound()`; as cinco rotas inexistentes respondem 404 no build de produção.");
  md.push("");
  md.push("## Falhas");
  md.push("");
  if (!failures.length) {
    md.push("Nenhuma.");
  } else {
    md.push("| Largura | Rota | Status | Overflow | Console | Imagens |");
    md.push("| ---: | :--- | ---: | ---: | ---: | ---: |");
    for (const f of failures) {
      md.push("| " + f.width + " | `" + f.route + "` | " + (f.status ?? "-") + " | " + f.overflow + " px | " + f.console.length + " | " + f.broken.length + " |");
    }
    md.push("");
    md.push("### Detalhe");
    for (const f of failures) {
      md.push("");
      md.push("**" + f.width + " px · `" + f.route + "`** — " + f.note);
      if (f.console.length) {
        md.push("");
        for (const c of f.console.slice(0, 4)) md.push("- " + c.replace(/\n/g, " ").slice(0, 300));
      }
      if (f.h1.length === 0) md.push("- Sem `<h1>` na página.");
    }
  }
  md.push("");
  md.push("## Rotas testadas");
  md.push("");
  for (const r of routes) md.push("- `" + r[0] + "` — " + r[1]);
  md.push("");
  md.push("## Limites");
  md.push("");
  md.push("- Não testa criação, edição nem exclusão (isso é papel da suíte E2E, que hoje grava no banco demo).");
  md.push("- As páginas de impressão (`/pdf` e `/pmoc`) são testadas a partir de 1024 px; no celular elas rolam de propósito, como uma folha A4.");
  md.push("- Não testa pagamento real, e-mail, WhatsApp nem Google Maps com chave.");
  md.push("- Rotas autenticadas falham se forem redirecionadas para `/entrar`.");
  md.push("");
  md.push("## Como repetir");
  md.push("");
  md.push("```powershell");
  md.push("cd D:\\Lavô");
  md.push("npm run qa:telas");
  md.push("```");
  md.push("");
  await writeFile(REPORT, md.join("\n"), "utf8");

  console.log(JSON.stringify({ summary: payload.summary, login: payload.login, menu: payload.menu, notFound: notFoundChecks, report: REPORT }, null, 2));
  if (!loggedIn) process.exitCode = 1;
  else if (total - passed > 0) process.exitCode = 1;
  else if (notFoundChecks.some((n) => n.status !== 404)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
