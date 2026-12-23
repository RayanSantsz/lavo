import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Termos de uso",
  description: "Condições de uso da plataforma Lavô para gestão de estofados e ar-condicionado.",
};

export default function TermsPage() {
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-caption font-semibold tracking-[0.08em] text-accent uppercase">Legal</p>
        <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Termos de uso</h1>
        <p className="text-body text-fg-soft">
          Última atualização: 15/12/2026 · Versão 1.0 ·{" "}
          <Link href="/privacidade" className="font-semibold text-accent hover:underline">
            Política de privacidade
          </Link>
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">1. Aceitação e objeto</h2>
        <p className="text-body text-fg-soft">
          O Lavô é uma plataforma de gestão para empresas de higienização e reforma de estofados e de manutenção de
          ar-condicionado: clientes, orçamentos, ordens de serviço, agenda, fotos, estoque, contratos preventivos e
          financeiro em um só lugar. Ao criar uma conta ou usar a plataforma, a empresa contratante e seus usuários
          concordam com estes termos. Se não concordarem, não devem usar o serviço.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">2. Conta e acesso</h2>
        <p className="text-body text-fg-soft">
          A conta pertence à empresa contratante. Cada usuário é responsável por manter suas credenciais em sigilo e
          por toda atividade feita com o seu acesso. Os dados informados no cadastro devem ser verdadeiros e
          atualizados. A empresa contratante é responsável por autorizar, revisar e remover os usuários da sua equipe,
          respeitando as permissões de cada perfil (proprietário, gerente, atendente e técnico). O uso da plataforma é
          destinado a pessoas maiores de 18 anos no exercício de atividade profissional.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">3. Uso aceitável</h2>
        <p className="text-body text-fg-soft">
          É proibido usar o Lavô para violar lei, acessar dados de outra empresa, tentar burlar autenticação ou
          permissões, enviar código malicioso, sobrecarregar o serviço ou armazenar conteúdo ilícito. O tratamento de
          dados pessoais na plataforma deve ter base legal e ser feito pela empresa contratante conforme a legislação
          aplicável, inclusive a LGPD.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">4. Planos, pagamento e cancelamento</h2>
        <p className="text-body text-fg-soft">
          Os planos, limites de uso e valores aplicáveis são os exibidos na tela de assinatura e no contrato com a
          empresa contratante. A falta de pagamento pode restringir o acesso conforme o contrato. O cancelamento pode
          ser solicitado pelo canal de suporte e passa a valer no fim do período já contratado, sem prejuízo da
          exportação dos dados e dos prazos legais de retenção descritos na política de privacidade.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">5. Dados e privacidade</h2>
        <p className="text-body text-fg-soft">
          A empresa contratante é a controladora dos dados dos seus clientes e da sua operação; o Lavô atua como
          operadora, tratando esses dados para prestar o serviço. As informações sobre dados coletados, finalidades,
          compartilhamento, retenção e direitos dos titulares estão na{" "}
          <Link href="/privacidade" className="font-semibold text-accent hover:underline">
            Política de privacidade
          </Link>
          .
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">6. Disponibilidade, suporte e alterações</h2>
        <p className="text-body text-fg-soft">
          Trabalhamos para manter a plataforma disponível com esforço comercialmente razoável, incluindo janelas de
          manutenção programada e correções de segurança. O suporte funciona pelos canais oficiais informados na
          plataforma. Podemos evoluir funcionalidades e alterar estes termos; mudanças relevantes serão comunicadas
          com antecedência razoável. O uso continuado após a atualização significa concordância com a nova versão.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">7. Propriedade intelectual e conteúdo</h2>
        <p className="text-body text-fg-soft">
          O software, a marca e os materiais do Lavô pertencem aos seus titulares. Os dados e conteúdos cadastrados pela
          empresa contratante continuam sendo dela; o Lavô recebe apenas a licença necessária para hospedar, processar
          e exibir esses dados enquanto o serviço for prestado.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">8. Suspensão, encerramento e responsabilidade</h2>
        <p className="text-body text-fg-soft">
          Podemos suspender ou encerrar contas em caso de uso indevido, risco de segurança ou inadimplência, avisando
          quando possível. A plataforma é fornecida no estado em que se encontra; não garantimos resultado comercial
          específico nem operação livre de erros. Nada nestes termos exclui responsabilidade por dolo ou culpa grave,
          nem direitos que a legislação consumerista ou trabalhista assegure de forma irrenunciável. Estes termos são
          regidos pelas leis brasileiras e eventuais controvérsias serão discutidas no foro do domicílio da empresa
          contratante.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">9. Contato</h2>
        <p className="text-body text-fg-soft">
          Dúvidas sobre estes termos podem ser enviadas pelo canal de suporte disponível na sua conta ou pelo e-mail{" "}
          <strong className="text-fg">contato@lavoservicos.com.br</strong>. Para assuntos de privacidade e dados pessoais,
          consulte a{" "}
          <Link href="/privacidade" className="font-semibold text-accent hover:underline">
            Política de privacidade
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
