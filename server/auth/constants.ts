/**
 * Constantes compartilhadas entre sessão, proxy e testes.
 * Não importa `server-only`: o proxy roda no runtime Node e também precisa delas.
 */
export const SESSION_COOKIE_NAME = "lavo_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const SESSION_ISSUER = "lavo";
export const SESSION_AUDIENCE = "lavo-app";
