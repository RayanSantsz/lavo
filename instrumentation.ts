import type { Instrumentation } from "next";
import { buildErrorLog, notifyAlert } from "./server/observability/log";

/**
 * Observabilidade do servidor (Next 16).
 * - register(): ponto único para inicializar Sentry/OTel quando houver conta.
 * - onRequestError(): log JSON sem PII + alerta opcional via webhook
 *   (LAVO_ALERT_WEBHOOK_URL). O digest identifica o erro no cliente.
 */
export function register() {
  // Sem provedor externo contratado: os logs estruturados ficam no console.
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const log = buildErrorLog({ error, request, context });
  console.error(JSON.stringify(log));
  await notifyAlert(log);
};
