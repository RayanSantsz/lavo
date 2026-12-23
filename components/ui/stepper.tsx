import { cn } from "@/lib/cn";
import {
  STAGE_CONFIG,
  WORK_ORDER_STAGES,
  STAGE_INDEX,
  lineForServices,
  type WorkOrderStage,
  stageSequenceFor,
  stagesText,
} from "@/domain/work-order/status";

export interface StepperProps {
  items: Array<{ stage: WorkOrderStage; services: string[]; line?: "estofados" | "climatizacao" }>;
  className?: string;
  showHint?: boolean;
}

/**
 * Barra de etapas. Estofados mantém as cinco etapas históricas; climatização
 * usa a sequência do equipamento (diagnóstico, execução, teste, entrega).
 */
export function Stepper({ items, className, showHint = true }: StepperProps) {
  if (items.length === 0) {
    return <p className="text-caption text-fg-muted">Sem itens para acompanhar.</p>;
  }

  const isAc = items.some((item) => lineForServices(item.services, item.line) === "climatizacao");
  const stages = isAc
    ? stageSequenceFor(items[0]!.services, items[0]!.line)
    : WORK_ORDER_STAGES.slice(0, 5);
  const indexOf = (item: (typeof items)[number]) => {
    if (!isAc) return STAGE_INDEX[item.stage];
    const sequence = stageSequenceFor(item.services, item.line);
    return sequence.indexOf(item.stage);
  };

  const minIndex = Math.min(...items.map(indexOf));
  const allDone = items.every((item) => item.stage === "entrega");

  const applies = (stage: WorkOrderStage) =>
    items.some((item) => stageSequenceFor(item.services, item.line).includes(stage));

  return (
    <div className={className}>
      <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }} aria-label="Etapas da ordem de serviço">
        {stages.map((stage, index) => {
          const isSkipped = !applies(stage);
          const isDone = items.every((item) => indexOf(item) > index) || (allDone && index === stages.length - 1);
          const isCurrent = index === minIndex && !allDone;
          const state = isSkipped ? "não se aplica" : isDone ? "concluída" : isCurrent ? "etapa atual" : "pendente";
          return (
            <li key={stage} className="min-w-0">
              <div
                className={cn(
                  "lv-step-bar h-1.5 rounded-pill",
                  isSkipped
                    ? "border border-dashed border-border bg-transparent"
                    : isDone
                      ? "bg-primary"
                      : isCurrent
                        ? "lv-step-bar--current bg-accent"
                        : "bg-border",
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "mt-2 block text-caption leading-tight break-words",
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
