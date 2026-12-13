#!/usr/bin/env node
/**
 * Recria o seed de demonstração no próximo acesso.
 * O runtime semeia automaticamente quando o db.json não existe.
 *
 * Uso:
 *   npm run db:seed
 *   node scripts/seed.mjs --dir .data/e2e
 *   $env:LAVO_DATA_DIR=".data/e2e"; node scripts/seed.mjs
 */
import { rm } from "node:fs/promises";
import path from "node:path";

const argIndex = process.argv.indexOf("--dir");
const fromArg = argIndex >= 0 ? process.argv[argIndex + 1] : undefined;
const dir = fromArg || process.env.LAVO_DATA_DIR || ".data";
const file = path.join(path.resolve(process.cwd(), dir), "db.json");

await rm(file, { force: true });
console.log(`Seed removido: ${file}`);
console.log("Abra a aplicação para recriar os dados de demonstração.");
