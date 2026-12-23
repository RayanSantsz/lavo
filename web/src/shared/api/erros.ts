/** Traduz erros do Supabase Auth para mensagens de interface em pt-BR, sem detalhes internos. */
export function mensagemDeErroAuth(erro: { code?: string; message?: string } | null | undefined): string {
  switch (erro?.code) {
    case "invalid_credentials":
      return "E-mail ou senha incorretos. Verifique os dados e tente novamente.";
    case "email_not_confirmed":
      return "Confirme seu e-mail antes de entrar.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Muitas tentativas. Aguarde um instante e tente novamente.";
    case "user_already_exists":
    case "email_exists":
      return "Já existe uma conta com este e-mail.";
    case "weak_password":
      return "A senha precisa ter pelo menos 6 caracteres.";
    default:
      return "Não foi possível concluir agora. Tente novamente em instantes.";
  }
}

export function mensagemErroSupabase(erro: unknown): string {
  if (erro && typeof erro === "object") {
    return mensagemDeErroAuth(erro as { code?: string; message?: string });
  }
  return "Não foi possível concluir agora. Tente novamente em instantes.";
}
