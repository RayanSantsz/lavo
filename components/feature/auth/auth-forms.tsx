"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { signInAction, signUpAction, type AuthState } from "@/server/actions/auth";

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
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  inputMode?: "text" | "tel" | "email";
};

function Field({
  label,
  name,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  hint,
  error,
  required,
  inputMode,
}: FieldProps) {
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
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-erro` : hint ? `${name}-dica` : undefined}
      />
      {hint && !error ? (
        <p id={`${name}-dica`} className="lv-auth__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${name}-erro`} className="lv-auth__field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PasswordField({
  label,
  error,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  label?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="lv-field lv-auth__pass">
      <label htmlFor="password">{label ?? "Senha"}</label>
      <div className="lv-auth__pass-control">
        <input
          id="password"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder="••••••••"
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "password-erro" : hint ? "password-dica" : undefined}
        />
        <button
          type="button"
          className="lv-auth__eye"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </div>
      {hint && !error ? (
        <p id="password-dica" className="lv-auth__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id="password-erro" className="lv-auth__field-error" role="alert">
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
  const [state, setState] = useState<AuthState>(initial);
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({ email: "", password: "" });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState(initial);
    startTransition(async () => {
      const result = await signInAction(initial, formData);
      if (result) setState(result);
    });
  }

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Bem-vindo de volta</p>
        <h2>Entre na sua conta</h2>
        <p>Acesse o painel da sua empresa.</p>
      </div>

      <form className="lv-auth__form" noValidate onSubmit={handleSubmit}>
        <FormError message={state.error} />
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="voce@empresa.com.br"
          required
          value={values.email}
          onChange={(value) => setValues((current) => ({ ...current, email: value }))}
          error={state.fieldErrors?.email?.[0]}
        />
        <PasswordField
          label="Senha"
          error={state.fieldErrors?.password?.[0]}
          value={values.password}
          onChange={(value) => setValues((current) => ({ ...current, password: value }))}
          autoComplete="current-password"
        />
        <div className="lv-auth__meta">
          <Link href="/recuperar">Esqueci minha senha</Link>
        </div>
        <button
          type="submit"
          data-ripple=""
          className="lv-btn lv-btn--mint lv-auth__cta lv-auth__submit"
          disabled={pending}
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
            {pending ? "Entrando…" : "Entrar"}
            {!pending ? <ArrowRight size={18} aria-hidden="true" /> : null}
          </span>
          {pending ? <span className="sr-only">Carregando</span> : null}
        </button>
      </form>

      <p className="lv-auth__switch">
        Ainda não tem conta? <Link href="/cadastro">Criar conta</Link>
      </p>
    </div>
  );
}

export function SignUpForm() {
  const [state, setState] = useState<AuthState>(initial);
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({ name: "", company: "", email: "", phone: "", password: "" });
  const [consent, setConsent] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState(initial);
    startTransition(async () => {
      const result = await signUpAction(initial, formData);
      if (result) setState(result);
    });
  }

  function update(field: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Comece agora</p>
        <h2>Crie sua conta</h2>
        <p className="lv-auth__head-sub">
          14 dias de teste no plano Equipe. Sem cartão. No próximo passo você escolhe a operação da empresa.
        </p>
      </div>

      <form className="lv-auth__form" noValidate onSubmit={handleSubmit}>
        <FormError message={state.error} />
        <Field
          label="Seu nome"
          name="name"
          autoComplete="name"
          placeholder="Seu nome completo"
          required
          value={values.name}
          onChange={(value) => update("name", value)}
          error={state.fieldErrors?.name?.[0]}
        />
        <Field
          label="Empresa"
          name="company"
          autoComplete="organization"
          placeholder="Nome da sua empresa"
          required
          value={values.company}
          onChange={(value) => update("company", value)}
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
            value={values.email}
            onChange={(value) => update("email", value)}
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
            value={values.phone}
            onChange={(value) => update("phone", maskPhone(value))}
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
          value={values.password}
          onChange={(value) => update("password", value)}
          error={state.fieldErrors?.password?.[0]}
        />
        <label className="lv-auth__consent">
          <input
            type="checkbox"
            name="consent"
            required
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            aria-invalid={state.fieldErrors?.consent?.[0] ? true : undefined}
          />
          <span>
            Concordo com o tratamento dos meus dados para criação da conta e operação do serviço, conforme a LGPD.
          </span>
        </label>
        {state.fieldErrors?.consent?.[0] ? (
          <p className="lv-auth__field-error" role="alert">
            {state.fieldErrors.consent[0]}
          </p>
        ) : null}
        <button
          type="submit"
          data-ripple=""
          className="lv-btn lv-btn--mint lv-auth__cta lv-auth__submit"
          disabled={pending}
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
            {pending ? "Criando conta…" : "Criar conta"}
          </span>
          {pending ? <span className="sr-only">Carregando</span> : null}
        </button>
      </form>

      <p className="lv-auth__switch">
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </div>
  );
}

export function RecoverForm() {
  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Recuperação</p>
        <h2>Recupere seu acesso</h2>
        <p>A recuperação automática por e-mail ainda não está ativa.</p>
      </div>

      <div role="status" className="lv-auth__success">
        <p>Recuperação automática ainda indisponível</p>
        <span>
          Ainda não enviamos e-mails de recuperação. Peça ao proprietário ou gerente da sua empresa para
          redefinir sua senha com o comando de suporte do Lavô.
        </span>
      </div>

      <p className="lv-auth__switch">
        Lembrou a senha? <Link href="/entrar">Entrar</Link>
      </p>
    </div>
  );
}
