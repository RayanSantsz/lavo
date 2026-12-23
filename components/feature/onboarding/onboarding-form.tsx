"use client";

import { useActionState, useState } from "react";
import { ArrowRight, Layers, Sofa, Wind } from "lucide-react";
import { completeOnboardingAction, type OnboardingState } from "@/server/actions/onboarding";
import { cn } from "@/lib/cn";

type Option = {
  value: "estofados" | "climatizacao" | "ambos";
  title: string;
  description: string;
  icon: typeof Sofa;
};

const OPTIONS: Option[] = [
  {
    value: "estofados",
    title: "Estofados",
    description: "Higienização, reforma e impermeabilização de sofás, poltronas e colchões.",
    icon: Sofa,
  },
  {
    value: "climatizacao",
    title: "Ar-condicionado",
    description: "Higienização, manutenção preventiva, reparos e contratos de PMOC.",
    icon: Wind,
  },
  {
    value: "ambos",
    title: "Os dois",
    description: "Uma base só para as duas operações, com histórico e financeiro separados por linha.",
    icon: Layers,
  },
];

const initial: OnboardingState = {};

export function OnboardingForm({ companyName }: { companyName: string }) {
  const [state, formAction, pending] = useActionState(completeOnboardingAction, initial);
  const [selected, setSelected] = useState<Option["value"] | "">("");

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Passo 1 de 1</p>
        <h2>Como sua empresa trabalha?</h2>
        <p>
          {companyName}, escolha a operação principal. Isso define o catálogo inicial e os módulos que você verá.
        </p>
      </div>

      <form action={formAction} className="lv-auth__form" noValidate>
        {state.error ? (
          <p role="alert" className="lv-auth__error">
            {state.error}
          </p>
        ) : null}

        <div className="lv-onboarding__options" role="radiogroup" aria-label="Tipo de operação">
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const checked = selected === option.value;
            return (
              <label
                key={option.value}
                className={cn("lv-onboarding__option", checked && "is-selected")}
                data-selected={checked}
              >
                <input
                  type="radio"
                  name="segment"
                  value={option.value}
                  checked={checked}
                  onChange={() => setSelected(option.value)}
                  className="sr-only"
                />
                <span className="lv-onboarding__icon" aria-hidden="true">
                  <Icon size={22} strokeWidth={1.7} />
                </span>
                <span className="lv-onboarding__copy">
                  <span className="lv-onboarding__title">{option.title}</span>
                  <span className="lv-onboarding__desc">{option.description}</span>
                </span>
                <span className="lv-onboarding__check" aria-hidden="true">
                  {checked ? "✓" : ""}
                </span>
              </label>
            );
          })}
        </div>

        <button
          type="submit"
          data-ripple=""
          className="lv-btn lv-btn--mint lv-auth__cta lv-auth__submit"
          disabled={!selected || pending}
          aria-busy={pending || undefined}
        >
          {pending ? (
            <span className="lv-foam lv-foam--btn" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : null}
          <span className={pending ? "invisible inline-flex items-center gap-2" : "inline-flex items-center gap-2"}>
            {pending ? "Preparando seu Lavô…" : "Começar no Lavô"}
            {!pending ? <ArrowRight size={18} aria-hidden="true" /> : null}
          </span>
          {pending ? <span className="sr-only">Carregando</span> : null}
        </button>
      </form>

      <p className="lv-auth__hint lv-onboarding__note">
        Você pode adicionar a outra operação depois em Configurações, sem perder o histórico.
      </p>
    </div>
  );
}
