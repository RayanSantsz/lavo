import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Como o Lavô trata dados pessoais, para quê, com quem compartilha e por quanto tempo guarda.",
};

export default function PrivacyPage() {
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-caption font-semibold tracking-[0.08em] text-accent uppercase">Legal</p>
        <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Política de privacidade</h1>
        <p className="text-body text-fg-soft">
          Última atualização: 15/12/2026 · Versão 1.0 ·{" "}
          <Link href="/termos" className="font-semibold text-accent hover:underline">
            Termos de uso
          </Link>
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">1. Quem é quem</h2>
        <p className="text-body text-fg-soft">
          O Lavô é uma plataforma usada por empresas de higienização e reforma de estofados e de manutenção de
          ar-condicionado. A <strong className="text-fg">empresa contratante</strong> é a controladora dos dados dos
          seus clientes e da sua operação, porque é ela quem decide como e por quê eles são tratados. O Lavô atua como{" "}
          <strong className="text-fg">operadora</strong>, tratando esses dados apenas para prestar o serviço, conforme as
          instruções da contratante. Para os dados de cadastro e uso da própria plataforma (usuários da conta), o Lavô
          responde como controlador.
        </p>
        <p className="text-body text-fg-soft">
          Esta política segue a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018) e descreve o tratamento
          feito na plataforma. A empresa contratante deve ter a sua própria política perante os seus clientes.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">2. Dados tratados</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-fg-soft">
          <li>
            <strong className="text-fg">Usuários da conta:</strong> nome, e-mail, telefone, função, hash da senha e
            registros de sessão.
          </li>
          <li>
            <strong className="text-fg">Clientes da empresa contratante:</strong> nome, CPF ou CNPJ, telefone, e-mail,
            endereço, observações de atendimento e registro de consentimento para comunicações.
          </li>
          <li>
            <strong className="text-fg">Operação de serviço:</strong> orçamentos e itens, ordens de serviço, peças,
            etapas, checklists, medições, agendamentos e contratos preventivos.
          </li>
          <li>
            <strong className="text-fg">Fotos:</strong> imagens de antes, depois e detalhe enviadas pela equipe.
          </li>
          <li>
            <strong className="text-fg">Financeiro:</strong> pagamentos, faturas e despesas.
          </li>
          <li>
            <strong className="text-fg">Auditoria e segurança:</strong> registros de ações (quem alterou o quê e
            quando) e logs técnicos sem dados pessoais em texto livre.
          </li>
          <li>
            <strong className="text-fg">Cookies:</strong> <code>lavo_session</code> (sessão autenticada, com validade de
            até 7 dias) e <code>lavo_theme</code> (preferência de tema claro/escuro, até 1 ano).
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">3. Finalidades e bases legais</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-fg-soft">
          <li>
            <strong className="text-fg">Execução de contrato:</strong> operar a plataforma e prestar os serviços
            contratados pela empresa contratante (cadastro, orçamento, OS, agenda, fotos, comunicação sobre o serviço).
          </li>
          <li>
            <strong className="text-fg">Obrigação legal ou regulatória:</strong> guarda de informações financeiras e
            fiscais pelo prazo aplicável.
          </li>
          <li>
            <strong className="text-fg">Legítimo interesse:</strong> segurança, prevenção a fraude, auditoria e
            continuidade do serviço, com controles de acesso e minimização.
          </li>
          <li>
            <strong className="text-fg">Consentimento:</strong> comunicações de marketing e lembretes opcionais ao
            cliente, quando marcado, podendo ser revogado a qualquer momento.
          </li>
        </ul>
        <p className="text-body text-fg-soft">
          O serviço pode ser executado mesmo sem o consentimento de marketing, porque a base principal do atendimento é
          o contrato de prestação do serviço.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">4. Compartilhamento</h2>
        <p className="text-body text-fg-soft">
          O Lavô não vende dados pessoais. Os dados são compartilhados apenas com quem é necessário para operar o
          serviço:
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-fg-soft">
          <li>provedores de banco de dados e hospedagem em nuvem contratados para hospedar a plataforma;</li>
          <li>
            consulta de CEP e CNPJ a serviços públicos (ViaCEP e BrasilAPI) quando a equipe usa o preenchimento
            automático de endereço ou de dados da empresa;
          </li>
          <li>Google Maps, quando configurado, para exibir o mapa do endereço do cliente;</li>
          <li>provedores de e-mail e de cobrança, quando contratados pela empresa contratante;</li>
          <li>autoridades públicas, quando houver obrigação legal ou ordem válida.</li>
        </ul>
        <p className="text-body text-fg-soft">
          Dentro da plataforma, o acesso segue o perfil de cada usuário e o isolamento entre empresas (cada empresa vê
          somente os seus dados).
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">5. Transferência internacional</h2>
        <p className="text-body text-fg-soft">
          Os provedores de nuvem e banco de dados podem processar dados em servidores fora do Brasil. Quando isso
          ocorrer, a contratação exige garantias contratuais e medidas de segurança compatíveis com a LGPD.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">6. Retenção e eliminação</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-fg-soft">
          <li>
            <strong className="text-fg">Cliente, orçamentos, ordens e fotos:</strong> enquanto a conta existir; após a
            exclusão do cliente, os dados pessoais são mantidos por até 30 dias para eventual restauração e depois
            anonimizados ou eliminados, incluindo as fotos.
          </li>
          <li>
            <strong className="text-fg">Financeiro:</strong> pagamentos, faturas e despesas são mantidos por até 5
            anos, para cumprir obrigação legal e fiscal.
          </li>
          <li>
            <strong className="text-fg">Auditoria:</strong> até 2 anos (5 anos quando ligada a financeiro).
          </li>
          <li>
            <strong className="text-fg">Logs técnicos:</strong> de 30 a 90 dias, sem dados pessoais em texto livre.
          </li>
          <li>
            <strong className="text-fg">Backups:</strong> 30 dias de cópias diárias e 12 meses de cópias mensais,
            cifradas.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">7. Direitos do titular</h2>
        <p className="text-body text-fg-soft">
          O titular pode pedir confirmação do tratamento, acesso, correção, anonimização, bloqueio ou eliminação de
          dados, portabilidade, informação sobre compartilhamento e revogação do consentimento. Os pedidos devem ser
          dirigidos à empresa contratante, que é a controladora dos dados dos seus clientes. O Lavô apoia a contratante
          com ferramentas na plataforma: a ficha do cliente tem a ação de{" "}
          <strong className="text-fg">exportar os dados do cliente</strong> em JSON, e a revogação do consentimento
          fica registrada na própria ficha.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">8. Cookies</h2>
        <p className="text-body text-fg-soft">
          Usamos apenas cookies necessários para manter a sessão autenticada e guardar a preferência de tema. Não usamos
          cookies de publicidade nem rastreadores de terceiros.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">9. Segurança e incidentes</h2>
        <p className="text-body text-fg-soft">
          Adotamos controles como transmissão cifrada (HTTPS), hash de senha, isolamento de dados por empresa,
          permissões por perfil, validação de entradas e backups cifrados. Nenhum sistema é imune a incidentes; se
          houver incidente de segurança relevante, a contratante e os titulares afetados serão comunicados nos termos
          da legislação aplicável.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">10. Encarregado e contato</h2>
        <p className="text-body text-fg-soft">
          A empresa contratante deve indicar o seu encarregado de proteção de dados e divulgá-lo aos seus clientes. Para
          dúvidas sobre o tratamento de dados da conta e da plataforma, use o canal de suporte disponível na sua conta
          ou o e-mail <strong className="text-fg">contato@lavoservicos.com.br</strong>.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-heading font-bold text-fg">11. Alterações</h2>
        <p className="text-body text-fg-soft">
          Esta política pode ser atualizada. Mudanças relevantes serão comunicadas com antecedência razoável e a data
          de atualização e versão ficam registradas no topo deste documento.
        </p>
      </section>
    </article>
  );
}
