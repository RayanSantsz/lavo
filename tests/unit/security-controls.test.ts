// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DEV_FALLBACK_SECRET, resolveAuthSecret } from "@/server/auth/secret";
import { isLegacySeedPassword, shouldRefuseLegacySeedLogin } from "@/server/auth/legacy-seed";
import { createRateLimiter, getClientIp } from "@/server/auth/rate-limit";
import { normalizePublicToken } from "@/server/auth/public-token";
import { stripImageMetadata } from "@/server/storage/image-metadata";
import { isUploadKeyForTenant } from "@/server/storage/local";
import { buildSecurityHeaders } from "@/lib/security-headers";

const utf8 = (value: string) => new TextEncoder().encode(value);
const text = (value: Uint8Array) => new TextDecoder().decode(value);
const containsMarker = (data: Uint8Array, marker: number) => Array.from(data).includes(marker);

describe("segredo de sessão", () => {
  it("usa fallback apenas fora de produção", () => {
    expect(text(resolveAuthSecret({ NODE_ENV: "development" }))).toBe(DEV_FALLBACK_SECRET);
    expect(text(resolveAuthSecret({ NODE_ENV: "test" }))).toBe(DEV_FALLBACK_SECRET);
  });

  it("falha fechado em produção sem AUTH_SECRET", () => {
    expect(() => resolveAuthSecret({ NODE_ENV: "production" })).toThrow(/AUTH_SECRET ausente/);
  });

  it("recusa segredo curto em produção", () => {
    expect(() => resolveAuthSecret({ NODE_ENV: "production", AUTH_SECRET: "curto" })).toThrow(
      /pelo menos 32/,
    );
  });

  it("recusa o placeholder do .env.example em produção", () => {
    expect(() =>
      resolveAuthSecret({
        NODE_ENV: "production",
        AUTH_SECRET: "troque-este-valor-em-producao-com-32-bytes-aleatorios",
      }),
    ).toThrow(/valor de exemplo/);
  });

  it("aceita segredo forte e preserva o valor", () => {
    const secret = "a".repeat(64);
    expect(text(resolveAuthSecret({ NODE_ENV: "production", AUTH_SECRET: secret }))).toBe(secret);
  });
});

describe("credencial legada do seed", () => {
  it("recusa a senha pública do seed em banco persistente", () => {
    expect(shouldRefuseLegacySeedLogin("postgres", true)).toBe(true);
    expect(shouldRefuseLegacySeedLogin("relational", true)).toBe(true);
  });

  it("permite o fixture local de testes (provider file)", () => {
    expect(shouldRefuseLegacySeedLogin("file", true)).toBe(false);
  });

  it("não afeta quem tem senha própria", () => {
    expect(shouldRefuseLegacySeedLogin("postgres", false)).toBe(false);
  });

  it("reconhece exatamente a senha pública do seed", () => {
    expect(isLegacySeedPassword("lavo1234", "lavo1234")).toBe(true);
    expect(isLegacySeedPassword("outra-senha", "lavo1234")).toBe(false);
  });
});

describe("rate limit em memória", () => {
  it("permite até o limite e bloqueia depois", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.check("k", 0).allowed).toBe(true);
    expect(limiter.check("k", 1).allowed).toBe(true);
    const blocked = limiter.check("k", 2);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(59_998);
  });

  it("reabre depois da janela", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 });
    expect(limiter.check("k", 0).allowed).toBe(true);
    expect(limiter.check("k", 500).allowed).toBe(false);
    expect(limiter.check("k", 1_000).allowed).toBe(true);
  });

  it("não cresce sem teto de chaves", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    limiter.check("a", 0);
    limiter.check("b", 1);
    limiter.check("c", 2);
    expect(limiter.size()).toBeLessThanOrEqual(2);
  });

  it("lê IP do primeiro x-forwarded-for", () => {
    const headers = new Map([
      ["x-forwarded-for", "203.0.113.9, 10.0.0.1"],
      ["x-real-ip", "10.0.0.9"],
    ]);
    expect(getClientIp({ get: (name) => headers.get(name) ?? null })).toBe("203.0.113.9");
  });
});

describe("token público de orçamento", () => {
  it("aceita base64url com tamanho mínimo", () => {
    expect(normalizePublicToken("a".repeat(32))).toBe("a".repeat(32));
    expect(normalizePublicToken("  AbC_123-xyz789ABC_123-xyz789  ")).toBe("AbC_123-xyz789ABC_123-xyz789");
  });

  it("rejeita token curto, vazio, com espaço ou HTML", () => {
    expect(normalizePublicToken("curto")).toBeNull();
    expect(normalizePublicToken("")).toBeNull();
    expect(normalizePublicToken("a".repeat(15))).toBeNull();
    expect(normalizePublicToken("a".repeat(129))).toBeNull();
    expect(normalizePublicToken("<script>alert(1)</script>")).toBeNull();
    expect(normalizePublicToken(123)).toBeNull();
  });
});

describe("chave de upload presa ao tenant", () => {
  it("aceita chave do próprio tenant", () => {
    expect(isUploadKeyForTenant("tnt_nimbus/abc.jpg", "tnt_nimbus")).toBe(true);
  });

  it("recusa chave de outro tenant, traversal e caminho aninhado", () => {
    expect(isUploadKeyForTenant("tnt_higieniza/abc.jpg", "tnt_nimbus")).toBe(false);
    expect(isUploadKeyForTenant("../tnt_nimbus/abc.jpg", "tnt_nimbus")).toBe(false);
    expect(isUploadKeyForTenant("tnt_nimbus/sub/abc.jpg", "tnt_nimbus")).toBe(false);
    expect(isUploadKeyForTenant("", "tnt_nimbus")).toBe(false);
  });
});

describe("remoção de metadados de imagem", () => {
  it("remove APP1/EXIF do JPEG e preserva APP0 e o fluxo", () => {
    const app1 = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
    const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
    const scan = [0xff, 0xda, 0x01, 0x02, 0x03, 0xff, 0xd9];
    const input = Uint8Array.from([0xff, 0xd8, ...app1, ...app0, ...scan]);

    const output = stripImageMetadata(input, "image/jpeg");

    expect(containsMarker(output, 0xe1)).toBe(false);
    expect(output[2]).toBe(0xff);
    expect(output[3]).toBe(0xe0);
    expect(Array.from(output.slice(-scan.length))).toEqual(scan);
  });

  it("remove tEXt/eXIf do PNG e preserva IHDR/IDAT/IEND", () => {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const chunk = (type: string, data: number[]) => {
      const length = data.length;
      return [
        (length >>> 24) & 0xff,
        (length >>> 16) & 0xff,
        (length >>> 8) & 0xff,
        length & 0xff,
        ...Array.from(utf8(type)),
        ...data,
        0,
        0,
        0,
        0,
      ];
    };
    const input = Uint8Array.from([
      ...signature,
      ...chunk("IHDR", Array(13).fill(0)),
      ...chunk("tEXt", Array.from(utf8("hello"))),
      ...chunk("eXIf", [1, 2, 3]),
      ...chunk("IDAT", [9, 9]),
      ...chunk("IEND", []),
    ]);

    const output = stripImageMetadata(input, "image/png");
    const asText = text(output);

    expect(asText).not.toContain("tEXt");
    expect(asText).not.toContain("eXIf");
    expect(asText).toContain("IHDR");
    expect(asText).toContain("IDAT");
    expect(asText).toContain("IEND");
  });

  it("remove EXIF/XMP do WebP e recalcula o tamanho RIFF", () => {
    const fourCC = (value: string) => Array.from(utf8(value));
    const chunk = (type: string, data: number[]) => {
      const size = data.length;
      const padding = size % 2 === 0 ? [] : [0];
      return [
        ...fourCC(type),
        size & 0xff,
        (size >>> 8) & 0xff,
        (size >>> 16) & 0xff,
        (size >>> 24) & 0xff,
        ...data,
        ...padding,
      ];
    };
    const exif = chunk("EXIF", [1, 2, 3, 4]);
    const image = chunk("VP8 ", [9, 9, 9]);
    const payload = [...fourCC("WEBP"), ...exif, ...image];
    const input = Uint8Array.from([
      ...fourCC("RIFF"),
      payload.length & 0xff,
      (payload.length >>> 8) & 0xff,
      (payload.length >>> 16) & 0xff,
      (payload.length >>> 24) & 0xff,
      ...payload,
    ]);

    const output = stripImageMetadata(input, "image/webp");
    const asText = text(output);

    expect(asText).not.toContain("EXIF");
    expect(asText).not.toContain("XMP ");
    expect(asText).toContain("VP8 ");
    expect(output.length).toBe(input.length - exif.length);
  });
});

describe("cabeçalhos de segurança", () => {
  it("produção não libera unsafe-eval e envia HSTS/CSP", () => {
    const headers = buildSecurityHeaders({ production: true });
    const csp = headers.find((header) => header.key === "Content-Security-Policy")?.value ?? "";
    const hsts = headers.find((header) => header.key === "Strict-Transport-Security")?.value ?? "";

    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'self' https://www.google.com");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(hsts).toContain("max-age=31536000");
    expect(headers.find((header) => header.key === "X-Frame-Options")?.value).toBe("DENY");
  });

  it("desenvolvimento mantém unsafe-eval para o React Refresh", () => {
    const headers = buildSecurityHeaders({ production: false });
    const csp = headers.find((header) => header.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("unsafe-eval");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});
