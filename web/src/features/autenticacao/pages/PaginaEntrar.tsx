import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { credenciaisSchema, type Credenciais } from "@/features/autenticacao/domain/credenciais";
import { entrar, entrarDemo } from "@/features/autenticacao/services/autenticacaoService";

const demoEmail = (import.meta.env.VITE_DEMO_EMAIL as string | undefined)?.trim() ?? "";
const demoSenha = (import.meta.env.VITE_DEMO_PASSWORD as string | undefined)?.trim() ?? "";

export function PaginaEntrar() {
  const navigate = useNavigate();
  const [erro, setErro] = useState<string | null>(null);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [demoCarregando, setDemoCarregando] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Credenciais>({
    resolver: zodResolver(credenciaisSchema),
    defaultValues: { email: "", senha: "" },
  });

  async function aoEnviar(dados: Credenciais) {
    setErro(null);
    try {
      await entrar(dados);
      navigate("/", { replace: true });
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível entrar agora. Tente novamente em instantes.",
      );
    }
  }

  async function aoClicarDemo() {
    setErro(null);
    if (!demoEmail || !demoSenha) {
      setErro("A demonstração será religada na Fase C (migração da autenticação).");
      return;
    }
    setDemoCarregando(true);
    try {
      await entrarDemo(demoEmail, demoSenha);
      navigate("/", { replace: true });
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível entrar na demonstração.",
      );
    } finally {
      setDemoCarregando(false);
    }
  }

  return (
    <div className="lv-auth__form-wrap">
      <div className="lv-auth__head">
        <p className="lv-eyebrow">Bem-vindo de volta</p>
        <h1>Entre na sua conta</h1>
        <p>Acesse o painel da sua empresa.</p>
      </div>

      <form onSubmit={handleSubmit(aoEnviar)} className="lv-auth__form" noValidate>
        {erro ? (
          <p role="alert" className="lv-auth__error">
            {erro}
          </p>
        ) : null}

        <div className="lv-field">
          <label htmlFor="email">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="voce@empresa.com.br"
            required
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "email-erro" : undefined}
            {...register("email")}
          />
          {errors.email ? (
            <p id="email-erro" className="lv-auth__field-error">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <div className="lv-field lv-auth__pass">
          <label htmlFor="senha">Senha</label>
          <input
            id="senha"
            type={mostrarSenha ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
            aria-invalid={errors.senha ? true : undefined}
            aria-describedby={errors.senha ? "senha-erro" : undefined}
            {...register("senha")}
          />
          <button
            type="button"
            className="lv-auth__eye"
            onClick={() => setMostrarSenha((valor) => !valor)}
            aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
          >
            {mostrarSenha ? (
              <EyeOff size={17} aria-hidden="true" />
            ) : (
              <Eye size={17} aria-hidden="true" />
            )}
          </button>
          {errors.senha ? (
            <p id="senha-erro" className="lv-auth__field-error">
              {errors.senha.message}
            </p>
          ) : null}
        </div>

        <div className="lv-auth__meta">
          <Link to="/recuperar">Esqueci minha senha</Link>
        </div>

        <button type="submit" className="lv-btn lv-btn--mint lv-auth__submit" disabled={isSubmitting}>
          {isSubmitting ? "Entrando…" : "Entrar"}
          {!isSubmitting ? <ArrowRight size={18} aria-hidden="true" /> : null}
        </button>
      </form>

      <div className="lv-auth__divider" aria-hidden="true">
        <span>ou</span>
      </div>

      <button
        type="button"
        className="lv-auth__demo-btn"
        aria-label="Entrar como demonstração"
        onClick={() => void aoClicarDemo()}
        disabled={demoCarregando}
      >
        {demoCarregando ? "Entrando…" : "Explorar demonstração"}
      </button>
      <p className="lv-auth__demo-note">Veja o sistema com dados de exemplo</p>

      <p className="lv-auth__switch">
        Ainda não tem conta? <Link to="/cadastro">Criar conta</Link>
      </p>
    </div>
  );
}
