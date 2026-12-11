#!/usr/bin/env node
/**
 * Recria o seed de demonstração no próximo acesso.
 * O runtime semeia automaticamente quando .data/db.json não existe.
 */
import { rm } from "node:fs/promises";
import path from "node:path";

const file = path.join(process.cwd(), ".data", "db.json");
await rm(file, { force: true });
console.log(`Seed removido: ${file}`);
console.log("Abra a aplicação (npm run dev -- --port 3001) para recriar os dados de demonstração.");
