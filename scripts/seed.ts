/**
 * Cria explicitamente o fixture local de desenvolvimento/QA (arquivo db.json).
 * O runtime não semeia sozinho; para Supabase/Postgres use as migrações/carga
 * aprovadas. Uso:
 *   npm run db:seed
 *   npx tsx scripts/seed.ts --dir .data/e2e
 *   $env:LAVO_DATA_DIR=".data/e2e"; npx tsx scripts/seed.ts
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSeedDatabase } from "../server/db/seed";

async function main() {
  const argIndex = process.argv.indexOf("--dir");
  const fromArg = argIndex >= 0 ? process.argv[argIndex + 1] : undefined;
  const dir = fromArg || process.env.LAVO_DATA_DIR || ".data";
  const file = path.join(path.resolve(process.cwd(), dir), "db.json");

  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(createSeedDatabase(), null, 2), "utf8");
  console.log(`Fixture local criado: ${file}`);
}

main().catch((error) => {
  console.error("Falha ao criar o fixture:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
