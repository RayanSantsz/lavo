#!/usr/bin/env node
/**
 * Descriptografa um dump do Lavô para um arquivo temporário.
 *
 * Uso:
 *   node scripts/db-decrypt.mjs <arquivo.dump.enc> <saida.dump>
 *
 * A chave fica em D:/Lavo-backups/keys/lavo-backup.key (ou LAVO_BACKUP_DIR).
 * Apague o arquivo em texto claro depois do uso.
 */
import { createDecipheriv } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  console.error("Uso: node scripts/db-decrypt.mjs <arquivo.dump.enc> <saida.dump>");
  process.exit(1);
}
if (!existsSync(source)) {
  console.error(`Arquivo não encontrado: ${source}`);
  process.exit(1);
}

const backupDir = path.resolve(process.env.LAVO_BACKUP_DIR ?? "D:/Lavo-backups");
const keyFile = path.join(backupDir, "keys", "lavo-backup.key");
if (!existsSync(keyFile)) {
  console.error(`Chave não encontrada: ${keyFile}`);
  process.exit(1);
}
const key = Buffer.from(readFileSync(keyFile, "utf8").trim(), "hex");
if (key.length !== 32) {
  console.error("Chave inválida: esperado AES-256 (32 bytes).");
  process.exit(1);
}

const payload = readFileSync(source);
if (payload.subarray(0, 7).toString("utf8") !== "LAVOBK1") {
  console.error("Cabeçalho inválido: não parece um dump do Lavô.");
  process.exit(1);
}
const iv = payload.subarray(7, 19);
const tag = payload.subarray(19, 35);
const ciphertext = payload.subarray(35);
const decipher = createDecipheriv("aes-256-gcm", key, iv);
decipher.setAAD(payload.subarray(0, 7));
decipher.setAuthTag(tag);
const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
writeFileSync(target, plain, { mode: 0o600 });
console.log(`OK: ${target} (${(plain.length / 1024).toFixed(1)} KB). Apague depois do uso.`);
