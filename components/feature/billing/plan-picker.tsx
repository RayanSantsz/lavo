"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import type { Plan, PlanCode } from "@/domain/entities";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { changePlanAction } from "@/server/actions/settings";
import { formatBRL } from "@/lib/format";
import { cn } from "@/lib/cn";

export function PlanPicker({ plans, currentCode }: { plans: Plan[]; currentCode: PlanCode }) {
  const [cycle, setCycle] = useState<"mensal" | "anual">("mensal");
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  function choose(plan: Plan) {
    if (plan.code === currentCode) return;
    startTransition(async () => {
      const result = await changePlanAction(plan.code);
      if (result?.error) {
        toast({ title: "Não foi possível trocar o plano", description: result.error, tone: "error" });
        return;
      }
      toast({
        title: `Plano ${plan.name} ativado`,
        description: "O novo limite já vale para as próximas ordens.",
      });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-pill border border-border bg-surface-sunken p-1" role="group" aria-label="Ciclo de cobrança">
          {(["mensal", "anual"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setCycle(option)}
              aria-pressed={cycle === option}
              className={cn(
                "min-h-9 rounded-pill px-4 text-body font-semibold capitalize transition-fast",
                cycle === option ? "bg-surface text-fg shadow-e1" : "text-fg-soft hover:text-fg",
              )}
            >
              {option}
            </button>
          ))}
        </div>
        <span className="rounded-pill bg-accent-soft px-3 py-1 text-caption font-semibold text-accent">
          2 meses grátis no anual
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => {
          const current = plan.code === currentCode;
          const recommended = plan.code === "profissional";
          const price = cycle === "anual" ? plan.priceCents * 10 : plan.priceCents;
          return (
            <div
              key={plan.code}
              className={cn(
                "relative flex flex-col rounded-card border bg-surface p-5",
                current || recommended ? "border-accent bg-accent-soft/40" : "border-border",
                current && "ring-2 ring-accent",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-heading font-extrabold text-fg">{plan.name}</h3>
                {current ? <span className="rounded-pill bg-primary px-2.5 py-0.5 text-caption font-semibold text-on-primary">Seu plano atual</span> : null}
                {!current && recommended ? (
                  <span className="rounded-pill bg-accent-soft px-2.5 py-0.5 text-caption font-semibold text-accent">
                    Recomendado
                  </span>
                ) : null}
              </div>
              <p className="mt-3 flex items-baseline gap-1">
                <span className="text-display leading-none font-extrabold tracking-[-0.03em] text-fg tabular">{formatBRL(price, { compact: true })}</span>
                <span className="text-caption text-fg-soft">/{cycle === "anual" ? "ano" : "mês"}</span>
              </p>
              <ul className="mt-4 flex flex-1 flex-col gap-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-body text-fg-soft">
                    <Check className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={2} aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                {current ? (
                  <Button fullWidth variant="primary" disabled icon={<Check className="size-4" aria-hidden="true" />}>
                    Plano atual
                  </Button>
                ) : (
                  <Button fullWidth variant="secondary" loading={pending} onClick={() => choose(plan)}>
                    Escolher plano
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
