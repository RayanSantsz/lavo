"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import {
  demoSignInAction,
  recoverAction,
  signInAction,
  signUpAction,
  type AuthState,
} from "@/server/actions/auth";

const initial: AuthState = {};

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  return digits.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}

type FieldProps = {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  inputMode?: "text" | "tel" | "email";
  value?: string;
  onChange?: (value: string) => void;
};

function Field({ label, name, type = "text", autoComplete, placeholder, hint, error, required, inputMode, value, onChange }: FieldProps) {
  return (
    <div className="lv-field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        inputMode={inputMode}
        value={value}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-erro` : hint ? `${name}-dica` : undefined}
      />
      {hint && !error ? (
        <p id={`${name}-dica`} className="lv-auth__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${name}-erro`} className="lv-auth__field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PasswordField({ error }: { error?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="lv-field lv-auth__pass">
      <label htmlFor="password">Senha</label>
      <input
        id="password"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        placeholder="••••••••"
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "password-erro" : undefined}
      />
      <button
        type="button"
        className="lv-auth__eye"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
      >
        {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
      {error ? (
        <p id="password-erro" className="lv-auth__field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="lv-auth__error">
      {message}
    </p>
  );
}

export function SignInForm() {
  const [state, formAction, pending] = useActionState(signInAction, initial);

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Bem-vindo de volta</p>
        <h1>Entre na sua conta</h1>
        <p>Acesse o painel da sua empresa.</p>
      </div>

      <form action={formAction} className="lv-auth__form" noValidate>
        <FormError message={state.error} />
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="voce@empresa.com.br"
          required
          error={state.fieldErrors?.email?.[0]}
        />
        <PasswordField error={state.fieldErrors?.password?.[0]} />
        <div className="lv-auth__meta">
          <Link href="/recuperar">Esqueci minha senha</Link>
        </div>
        <button type="submit" className="lv-btn lv-btn--mint lv-auth__submit" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
          {!pending ? <ArrowRight size={18} aria-hidden="true" /> : null}
        </button>
      </form>

      <div className="lv-auth__divider" aria-hidden="true">
        <span>ou</span>
      </div>

      <form action={demoSignInAction}>
        <button type="submit" className="lv-auth__demo-btn" aria-label="Entrar como demonstração">
          Explorar demonstração
        </button>
      </form>
      <p className="lv-auth__demo-note">Veja o sistema com dados de exemplo</p>

      <p className="lv-auth__switch">
        Ainda não tem conta? <Link href="/cadastro">Criar conta</Link>
      </p>
    </div>
  );
}

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(signUpAction, initial);
  const [phone, setPhone] = useState("");

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Comece agora</p>
        <h1>Crie sua conta</h1>
        <p className="lv-auth__head-sub">
          14 dias de teste no plano Equipe. Sem cartão. No próximo passo você escolhe a operação da empresa.
        </p>
      </div>

      <form action={formAction} className="lv-auth__form" noValidate>
        <FormError message={state.error} />
        <Field
          label="Seu nome"
          name="name"
          autoComplete="name"
          placeholder="Marcos Almeida"
          required
          error={state.fieldErrors?.name?.[0]}
        />
        <Field
          label="Empresa"
          name="company"
          autoComplete="organization"
          placeholder="Estofados Nimbus"
          required
          error={state.fieldErrors?.company?.[0]}
        />
        <div className="lv-auth__row">
          <Field
            label="E-mail"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="voce@empresa.com.br"
            required
            error={state.fieldErrors?.email?.[0]}
          />
          <Field
            label="Telefone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(11) 99999-0000"
            required
            value={phone}
            onChange={(value) => setPhone(maskPhone(value))}
            error={state.fieldErrors?.phone?.[0]}
          />
        </div>
        <Field
          label="Senha"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          hint="Mínimo de 8 caracteres."
          error={state.fieldErrors?.password?.[0]}
        />
        <label className="lv-auth__consent">
          <input type="checkbox" name="consent" required />
          <span>
            Concordo com o tratamento dos meus dados para criação da conta e operação do serviço, conforme a LGPD.
          </span>
        </label>
        {state.fieldErrors?.consent?.[0] ? (
          <p className="lv-auth__field-error" role="alert">
            {state.fieldErrors.consent[0]}
          </p>
        ) : null}
        <button type="submit" className="lv-btn lv-btn--mint lv-auth__submit" disabled={pending}>
          {pending ? "Criando conta…" : "Criar conta"}
        </button>
      </form>

      <p className="lv-auth__switch">
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </div>
  );
}

export function RecoverForm() {
  const [state, formAction, pending] = useActionState(recoverAction, initial);

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Recuperação</p>
        <h1>Recupere seu acesso</h1>
        <p>Informe o e-mail da conta. Enviaremos um link seguro para criar uma nova senha.</p>
      </div>

      {state.message ? (
        <div role="status" className="lv-auth__success">
          <p>Verifique seu e-mail</p>
          <span>{state.message}</span>
        </div>
      ) : (
        <form action={formAction} className="lv-auth__form" noValidate>
          <FormError message={state.error} />
          <Field
            label="E-mail"
            name="email"
            type="email"
            autoComplete="email"
            required
            error={state.fieldErrors?.email?.[0]}
          />
          <button type="submit" className="lv-btn lv-btn--mint lv-auth__submit" disabled={pending}>
            {pending ? "Enviando…" : "Enviar link de recuperação"}
          </button>
        </form>
      )}

      <p className="lv-auth__switch">
        Lembrou a senha? <Link href="/entrar">Entrar</Link>
      </p>
    </div>
  );
}
