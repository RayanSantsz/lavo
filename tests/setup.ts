import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, vi } from "vitest";

/**
 * `server/db/store.ts` resolve `LAVO_DATA_DIR` **no momento do import**.
 * Este setup roda antes de qualquer módulo de teste, então cada arquivo de teste
 * ganha um diretório isolado e nunca toca `D:\Lavô\.data`.
 */
const dataDir = mkdtempSync(path.join(tmpdir(), "lavo-tests-"));
process.env.LAVO_DATA_DIR = dataDir;
// Default determinístico para `publicQuoteUrl` e para links gerados em teste.
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3001";
// O código de produção depende só de `timeZone` explícito do `lib/format.ts`;
// ainda assim fixamos TZ para qualquer `new Date()` local acabar previsível.
process.env.TZ = "America/Sao_Paulo";

// jest-dom só faz sentido quando existe DOM (ambiente jsdom).
if (typeof window !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

afterAll(() => {
  rmSync(dataDir, { recursive: true, force: true });
});
