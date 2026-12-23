#!/usr/bin/env node
/**
 * Define uma senha própria para um usuário existente no lavo_state (Supabase).
 * Usado para tirar contas antigas da senha pública do seed antes do go-live.
 *
 * A senha não é aceita por argumento (evita histórico do shell):
 *   $env:LAVO_EMAIL="pessoa@empresa.com.br"
 *   $env:LAVO_NEW_PASSWORD="..."   (mínimo 12 caracteres, diferente da senha do seed)
 *   node scripts/set-password.mjs
 */
import pg from "pg";
import { randomBytes, scryptSync } from "node:crypto";
import { loadEnvFile } from "node:process";

for (const file of [".env.local", ".env"]) {
  try {
    loadEnvFile(file);
  } catch {
    // opcional
  }
}

const email = (process.env.LAVO_EMAIL ?? "").trim().toLowerCase();
const password = process.env.LAVO_NEW_PASSWORD ?? "";
if (!email || !email.includes("@")) {
  console.error("Defina LAVO_EMAIL com o e-mail da conta.");
  process.exit(1);
}
if (password.length < 12) {
  console.error("LAVO_NEW_PASSWORD precisa ter pelo menos 12 caracteres.");
  process.exit(1);
}
if (password === "lavo1234") {
  console.error("Escolha uma senha diferente da senha pública do seed.");
  process.exit(1);
}

function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(value, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: url,
  max: 1,
  connectionTimeoutMillis: 15_000,
  ssl: process.env.LAVO_DB_SSL === "disable" ? false : { rejectUnauthorized: false },
});

try {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const current = await client.query("select data from lavo_state where id = 'main' for update");
    const db = current.rows[0]?.data;
    if (!db || !Array.isArray(db.users)) throw new Error("lavo_state/main ausente ou inválido.");
    const user = db.users.find((entry) => String(entry.email ?? "").toLowerCase() === email);
    if (!user) throw new Error("Usuário não encontrado.");
    user.passwordHash = hashPassword(password);
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    await client.query("update lavo_state set data = $1, updated_at = now() where id = 'main'", [
      JSON.stringify(db),
    ]);
    await client.query("commit");
    console.log(`Senha atualizada para ${email} (tenant ${user.tenantId}). Sessões antigas invalidadas.`);
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error("Falha:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
