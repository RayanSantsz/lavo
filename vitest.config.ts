import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url)).replace(/\\/g, "/");

/**
 * Suíte unitária/integração do Lavô.
 *
 * - jsdom é o ambiente padrão (pronto para componentes de UI);
 *   testes de servidor/contrato declaram `// @vitest-environment node`.
 * - `server-only` lança erro fora do runtime RSC; aqui é apontado para um stub vazio.
 * - `tests/e2e` é Playwright e nunca entra na suíte do Vitest.
 * - Cobertura exige 90% apenas das regras puras de domínio e dos utilitários
 *   de formatação/validação — nunca do app inteiro.
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${root}/` },
      { find: /^server-only$/, replacement: `${root}/tests/stubs/server-only.ts` },
    ],
  },
  // Sem @vitejs/plugin-react: os testes não usam Fast Refresh. O JSX é resolvido
  // pelo transform nativo (oxc) do Vite 8 a partir de `jsx: "react-jsx"` do tsconfig.
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: [
      "tests/unit/**/*.test.{ts,tsx}",
      "tests/contracts/**/*.test.{ts,tsx}",
      "tests/integration/**/*.test.{ts,tsx}",
      "tests/a11y/**/*.test.{ts,tsx}",
    ],
    exclude: ["node_modules/**", ".next/**", "tests/e2e/**"],
    reporters: ["default"],
    testTimeout: 15_000,
    hookTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
      include: ["domain/**/*.ts", "lib/format.ts", "lib/masks.ts", "lib/validators.ts"],
      // entities.ts é somente tipos: compila para um módulo vazio.
      exclude: ["domain/entities.ts"],
      thresholds: {
        "domain/**": {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
        "lib/format.ts": {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
        "lib/masks.ts": {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
        "lib/validators.ts": {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
      },
    },
  },
});
