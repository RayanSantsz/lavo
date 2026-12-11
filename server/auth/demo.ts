/**
 * Login de demonstração é uma conveniência de desenvolvimento.
 * Em produção ele fica desligado por padrão e só liga com `LAVO_ENABLE_DEMO=1`
 * (decisão explícita do dono, ciente de que o seed usa senha conhecida).
 */
export function demoLoginEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" || env.LAVO_ENABLE_DEMO === "1";
}
