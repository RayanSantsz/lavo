import { cn } from "@/lib/cn";
import {
  STAGE_CONFIG,
  WORK_ORDER_STAGES,
  STAGE_INDEX,
  type WorkOrderStage,
  stageSequenceFor,
} from "@/domain/work-order/status";
import { stagesText } from "@/domain/work-order/status";

export interface StepperProps {
  items: Array<{ stage: WorkOrderStage; services: string[] }>;
  className?: string;
  showHint?: boolean;
}

/**
 * Barra de etapas: Recebido · Higienização · Reforma · Secagem · Entrega.
 * O estado agregado usa a etapa mais atrasada entre os itens da OS.
 */
export function Stepper({ items, className, showHint = true }: StepperProps) {
  const stages = WORK_ORDER_STAGES;
  if (items.length === 0) {
    return <p className="text-caption text-fg-muted">Sem itens para acompanhar.</p>;
  }

  const minIndex = Math.min(...items.map((item) => STAGE_INDEX[item.stage]));
  const allDone = items.every((item) => item.stage === "entrega");

  const applies = (stage: WorkOrderStage) =>
    items.some((item) => stageSequenceFor(item.services).includes(stage));

  return (
    <div className={className}>
      <ol className="grid grid-cols-5 gap-1.5" aria-label="Etapas da ordem de serviço">
        {stages.map((stage, index) => {
          const isSkipped = !applies(stage);
          const isDone = items.every((item) => STAGE_INDEX[item.stage] > index) || (allDone && index === stages.length - 1);
          const isCurrent = index === minIndex && !allDone;
          const state = isSkipped ? "não se aplica" : isDone ? "concluída" : isCurrent ? "etapa atual" : "pendente";
          return (
            <li key={stage} className="min-w-0">
              <div
                className={cn(
                  "h-1.5 rounded-pill",
                  isSkipped
                    ? "border border-dashed border-border bg-transparent"
                    : isDone
                      ? "bg-primary"
                      : isCurrent
                        ? "bg-accent"
                        : "bg-border",
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "mt-2 block text-caption leading-tight",
                  isCurrent ? "font-bold text-fg" : isSkipped ? "text-fg-muted" : "text-fg-soft",
                )}
                aria-current={isCurrent ? "step" : undefined}
              >
                {STAGE_CONFIG[stage].label}
                <span className="sr-only"> — {state}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {showHint ? (
        <p className="mt-2 text-caption text-fg-muted">
          {allDone ? "Todas as peças concluíram a produção." : stagesText(items)}
        </p>
      ) : null}
    </div>
  );
}
