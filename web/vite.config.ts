import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const root = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(root, "./src"),
    },
  },
  // Enquanto a SPA compartilha os assets (logos, fotos) e o CSS do Lavô com o app
  // Next em produção, aponta o publicDir para a pasta pública do repositório e
  // permite ler os estilos fora de web/.
  publicDir: path.resolve(root, "../public"),
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [path.resolve(root, "..")],
    },
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
