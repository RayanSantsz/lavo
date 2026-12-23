/**
 * Cifra e decifra backups JSON do Lavô (AES-256-GCM, cabeçalho LAVOJS1).
 * A chave é a mesma do dump do Postgres (D:/Lavo-backups/keys/lavo-backup.key,
 * ou LAVO_BACKUP_DIR). O backup JSON nunca deve ficar em texto claro com PII.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const JSON_BACKUP_MAGIC = Buffer.from("LAVOJS1", "utf8");

export function defaultBackupDir() {
  return path.resolve(process.env.LAVO_BACKUP_DIR ?? "D:/Lavo-backups");
}

export function backupKeyFile(dir = defaultBackupDir()) {
  return path.join(dir, "keys", "lavo-backup.key");
}

export function loadBackupKey(dir = defaultBackupDir()) {
  const file = backupKeyFile(dir);
  if (!existsSync(file)) {
    throw new Error(
      `Chave de backup não encontrada em ${file}. Rode npm run db:dump uma vez ou defina LAVO_BACKUP_DIR.`,
    );
  }
  const hex = readFileSync(file, "utf8").trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`Chave inválida em ${file}`);
  return Buffer.from(hex, "hex");
}

export function loadOrCreateBackupKey(dir = defaultBackupDir()) {
  const file = backupKeyFile(dir);
  if (existsSync(file)) return loadBackupKey(dir);
  const key = randomBytes(32);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, key.toString("hex"), { encoding: "utf8", mode: 0o600 });
  return key;
}

export function isEncryptedJsonBackup(payload) {
  return payload.length >= 35 && payload.subarray(0, 7).equals(JSON_BACKUP_MAGIC);
}

export function encryptJsonBackup(plain, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(JSON_BACKUP_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([JSON_BACKUP_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptJsonBackup(payload, key) {
  if (!isEncryptedJsonBackup(payload)) {
    throw new Error("Arquivo não é um backup JSON cifrado do Lavô.");
  }
  const iv = payload.subarray(7, 19);
  const tag = payload.subarray(19, 35);
  const ciphertext = payload.subarray(35);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(JSON_BACKUP_MAGIC);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
