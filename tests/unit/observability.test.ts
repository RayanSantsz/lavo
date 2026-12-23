// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildErrorLog, notifyAlert, requestPathname } from "@/server/observability/log";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("log estruturado de erro", () => {
  it("remove query string (PII) e não inclui mensagem crua", () => {
    const error = Object.assign(new Error("falha com telefone 5571999999999"), { digest: "abc123", code: "42P01" });
    const log = buildErrorLog({
      error,
      request: { path: "/clientes/cus_1?telefone=5571999999999&q=ana", method: "GET" },
      context: { routerKind: "App Router", routePath: "/clientes/[id]", routeType: "render" },
      at: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(log.path).toBe("/clientes/cus_1");
    expect(log.digest).toBe("abc123");
    expect(log.code).toBe("42P01");
    expect(log.routePath).toBe("/clientes/[id]");
    expect(JSON.stringify(log)).not.toContain("5571999999999");
    expect(JSON.stringify(log)).not.toContain("telefone=");
  });

  it("requestPathname tolera entrada inválida", () => {
    expect(requestPathname("http://[inválido")).toBe("/");
    expect(requestPathname("/financeiro?aba=receber")).toBe("/financeiro");
  });

  it("redige o token público de orçamento em path e alerta", () => {
    expect(requestPathname("/orcamento/abcDEF123_-xyz")).toBe("/orcamento/[token]");
    expect(requestPathname("/orcamento/abcDEF123_-xyz/obrigado")).toBe("/orcamento/[token]/obrigado");
    const log = buildErrorLog({
      error: new Error("falha"),
      request: { path: "/orcamento/tok_secreto_123?x=1", method: "GET" },
      context: { routerKind: "App Router", routePath: "/orcamento/[token]", routeType: "render" },
      at: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(log.path).toBe("/orcamento/[token]");
    expect(JSON.stringify(log)).not.toContain("tok_secreto_123");
  });
});

describe("alerta de 5xx", () => {
  it("é no-op sem webhook configurado", async () => {
    vi.stubEnv("LAVO_ALERT_WEBHOOK_URL", "");
    expect(await notifyAlert({ event: "request_error" })).toBe(false);
  });

  it("posta o payload no webhook configurado", async () => {
    vi.stubEnv("LAVO_ALERT_WEBHOOK_URL", "https://alerta.exemplo/hook");
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ok = await notifyAlert({ event: "request_error", path: "/clientes" });
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init.body))).toMatchObject({
      source: "lavo",
      event: "request_error",
      path: "/clientes",
    });
  });

  it("não lança quando o webhook falha", async () => {
    vi.stubEnv("LAVO_ALERT_WEBHOOK_URL", "https://alerta.exemplo/hook");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    expect(await notifyAlert({ event: "request_error" })).toBe(false);
  });
});
