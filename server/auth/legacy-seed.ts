/**
 * O fixture local usa uma senha conhecida publicamente. Em bancos persistentes
 * (Supabase/Postgres/relacional) essa senha nunca autentica: contas antigas com
 * o hash do seed precisam receber uma senha própria antes do go-live.
 */
export function isLegacySeedPassword(password: string, seedPassword: string): boolean {
  return password === seedPassword;
}

export function shouldRefuseLegacySeedLogin(provider: string, matchesLegacySeed: boolean): boolean {
  return provider !== "file" && matchesLegacySeed;
}
