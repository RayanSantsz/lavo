import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    // Domínio é TypeScript puro: padrão em node (rápido). Testes de UI declaram
    // `// @vitest-environment jsdom` no topo do arquivo.
    environment: "node",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    css: false,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      reporter: ["text", "html"],
      include: ["src/features/*/domain/**", "src/shared/utils/**"],
    },
  },
});
