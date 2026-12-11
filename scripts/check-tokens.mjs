#!/usr/bin/env node
/**
 * Guardião dos tokens visuais: falha se encontrar cor literal, tamanho de fonte
 * arbitrário ou raio arbitrário fora de styles/tokens.css e styles/globals.css.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const TARGET_DIRS = ["app", "components", "domain", "lib", "server"];
const EXTENSIONS = new Set([".ts", ".tsx", ".css"]);
const violations = [];

async function walk(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (["node_modules", ".next", ".data", "coverage", "storage", "public"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (EXTENSIONS.has(path.extname(entry.name))) await check(full);
  }
}

async function check(file) {
  const normalized = file.replace(/\\/g, "/");
  if (normalized.endsWith("styles/tokens.css") || normalized.endsWith("styles/globals.css")) return;
  // themeColor do viewport é metadado do navegador, não CSS.
  if (normalized.endsWith("app/layout.tsx")) return;
  // Documento de fallback quando o próprio layout raiz falha: CSS global indisponível.
  if (normalized.endsWith("app/global-error.tsx")) return;
  const text = await fs.readFile(file, "utf8");
  const lines = text.split(/\r?\n/);
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");

  lines.forEach((line, index) => {
    const checks = [
      [/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/, "cor hexadecimal fora dos tokens"],
      [/\b(?:bg|text|border|ring|outline|fill|stroke)-\[#/, "cor arbitrária em classe utilitária"],
      [/\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/, "tamanho de fonte arbitrário"],
      [/\brounded(?:-[a-z]+)?-\[\d+px\]/, "raio arbitrário"],
    ];
    for (const [regex, message] of checks) {
      if (regex.test(line)) {
        violations.push(`${rel}:${index + 1} — ${message}: ${line.trim().slice(0, 100)}`);
      }
    }
  });
}

for (const dir of TARGET_DIRS) await walk(path.join(ROOT, dir));

if (violations.length > 0) {
  console.error(`\n${violations.length} violação(ões) de token encontradas:\n`);
  for (const violation of violations) console.error(`  ${violation}`);
  console.error("\nUse as classes semânticas de styles/tokens.css.\n");
  process.exit(1);
}

console.log("Tokens OK — nenhuma cor, tamanho ou raio fora do Design System.");
