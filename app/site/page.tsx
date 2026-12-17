import type { CSSProperties } from "react";
import type { Metadata } from "next";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Package,
  Users,
  Wallet,
  Wind,
} from "lucide-react";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingMotion } from "@/components/landing/landing-motion";
import { LiquidLoader } from "@/components/landing/liquid-loader";
import { ContactForm, NewsletterForm } from "@/components/landing/landing-forms";
import { PendulumWipeHero } from "@/components/ui/pendulum-wipe-hero";

const WORDS = "Seu sofá e seu ar voltam a ser o melhor da casa".split(" ");

export const metadata: Metadata = {
  title: "Lavô — Gestão de estofados e climatização",
  description:
    "Orçamento, OS, agenda, estoque, financeiro e contratos preventivos para empresas de higienização de estofados e manutenção de ar-condicionado.",
};

const CASES = [
  {
    num: "01",
    tag: "Painel",
    title: "Tudo o que importa hoje",
    desc: "Atendimentos, faturamento, atrasos e a agenda da equipe em uma tela que abre no celular.",
    img: "/landing/app-dashboard.png",
    alt: "Painel do Lavô com indicadores financeiros, agenda do dia e últimas ordens de serviço",
    width: 1440,
    height: 1000,
    path: "lavo.app/painel",
    phone: false,
  },
  {
    num: "02",
    tag: "Agenda",
    title: "A semana sem conflito",
    desc: "Visão por dia ou semana, técnico, deslocamento e janela de atendimento. O conflito aparece antes de virar atraso.",
    img: "/landing/app-agenda.png",
    alt: "Agenda semanal do Lavô com serviços por horário, técnicos e painel de rota",
    width: 1440,
    height: 1000,
    path: "lavo.app/agenda",
    phone: false,
  },
  {
    num: "03",
    tag: "Orçamento",
    title: "Do sofá ao WhatsApp",
    desc: "Itens do catálogo, deslocamento, desconto, validade e link de aprovação. O cliente aprova sem instalar nada.",
    img: "/landing/app-orcamento.png",
    alt: "Editor de orçamento do Lavô com itens, deslocamento e resumo de valores",
    width: 1440,
    height: 1000,
    path: "lavo.app/orcamentos/novo",
    phone: false,
  },
  {
    num: "04",
    tag: "Reforma",
    title: "Cada etapa, material e prazo",
    desc: "Sete etapas de oficina, fotos, tecido, espuma, aprovação do cliente e a data prometida sempre à vista.",
    img: "/landing/app-os-reforma.png",
    alt: "Detalhe de uma ordem de serviço de reforma no Lavô, com etapas, escopo e materiais",
    width: 1440,
    height: 1000,
    path: "lavo.app/ordens/os",
    phone: false,
  },
  {
    num: "05",
    tag: "Relatórios",
    title: "O mês em números, sem planilha",
    desc: "Faturamento, ticket médio, tempo por etapa e serviços mais vendidos. Tudo pronto para exportar e decidir.",
    img: "/landing/app-relatorios.png",
    alt: "Relatórios do Lavô com faturamento, ticket médio, tempo por etapa e serviços mais vendidos",
    width: 1440,
    height: 1000,
    path: "lavo.app/relatorios",
    phone: false,
  },
];

const MODULES = [
  {
    icon: Users,
    title: "Clientes",
    img: "/landing/ph-clientes.jpg",
    alt: "Sala de estar com sofá, mesa lateral e caderno de atendimento",
    text: "Histórico, endereço, preferências e consentimento no mesmo cadastro.",
    tags: ["PF e PJ", "CEP", "LGPD"],
  },
  {
    icon: FileText,
    title: "Orçamentos",
    img: "/landing/ph-orcamentos.jpg",
    alt: "Amostras de tecido, rolos, prancheta e trena sobre a bancada",
    text: "Preço por peça, deslocamento, desconto e aprovação por link.",
    tags: ["Catálogo", "WhatsApp", "Validade"],
  },
  {
    icon: ClipboardCheck,
    title: "Ordens",
    img: "/landing/ph-ordens.jpg",
    alt: "Cadeira em reforma na oficina de estofados",
    text: "Etapas, fotos, materiais e status macro calculado por item.",
    tags: ["Lavagem", "Reforma", "Checklist"],
  },
  {
    icon: CalendarDays,
    title: "Agenda",
    img: "/landing/ph-agenda.jpg",
    alt: "Agenda aberta com mapa de rota, chaves, celular e escova sobre a mesa",
    text: "Semana por equipe, janelas de atendimento e rotas sem sobreposição.",
    tags: ["Técnicos", "Rotas", "Conflitos"],
  },
  {
    icon: Package,
    title: "Estoque",
    img: "/landing/ph-estoque.jpg",
    alt: "Prateleira com tecidos, espumas, frascos e ferramentas",
    text: "Saldo, mínimo e consumo vinculado a cada ordem de serviço.",
    tags: ["Insumos", "Baixa", "Alerta"],
  },
  {
    icon: Wallet,
    title: "Financeiro",
    img: "/landing/ph-financeiro.jpg",
    alt: "Mesa com calculadora, papéis, moedas e caderno para fechar o mês",
    text: "Recebíveis, despesas, ticket médio e margem estimada por serviço.",
    tags: ["PIX", "A receber", "Margem"],
  },
  {
    icon: Wind,
    title: "Equipamentos",
    img: "/landing/ph-equipamentos.jpg",
    alt: "Split instalado acima de um sofá em uma sala clara",
    text: "Marca, modelo, BTUs, local e histórico completo de cada ar-condicionado.",
    tags: ["QR", "Histórico", "Garantia"],
  },
  {
    icon: FileCheck2,
    title: "Contratos",
    img: "/landing/ph-contratos.jpg",
    alt: "Sala com sofá e ar-condicionado prontos para a manutenção preventiva",
    text: "Preventivas recorrentes, visitas previstas e controle de PMOC por cliente.",
    tags: ["Mensal", "PMOC", "Visitas"],
  },
];

const SERVICES = [
  {
    index: "01",
    title: "Chegou, limpou, registrou",
    text: "O checklist abre no celular com o estado da peça, os produtos usados e a assinatura do cliente. A foto entra na OS, não no grupo da equipe.",
    tags: ["Checklist", "Fotos", "Assinatura"],
    img: "/landing/sv-checklist.jpg",
    alt: "Profissional higienizando um sofá com aspirador",
    phone: false,
  },
  {
    index: "02",
    title: "A reforma tem etapa e prazo",
    text: "Sete etapas de oficina, tecido e espuma rastreados, aprovação do cliente antes da compra e a data prometida sempre à vista.",
    tags: ["7 etapas", "Materiais", "Prazo"],
    img: "/landing/sv-reforma.jpg",
    alt: "Profissional costurando o revestimento de um estofado",
    phone: false,
  },
  {
    index: "03",
    title: "O preço fecha antes da visita",
    text: "Catálogo, deslocamento ida e volta, desconto e link de aprovação. O cliente aprova sem instalar nada e a OS nasce preenchida.",
    tags: ["Catálogo", "Link", "WhatsApp"],
    img: "/landing/sv-orcamento.jpg",
    alt: "Tecido sendo escolhido para compor o orçamento",
    phone: false,
  },
  {
    index: "04",
    title: "A equipe sabe a ordem do dia",
    text: "Semana por técnico, janela de chegada e rota. O conflito aparece antes de virar atraso e o deslocamento entra no preço.",
    tags: ["Rotas", "Equipe", "Janelas"],
    img: "/landing/sv-agenda.jpg",
    alt: "Equipe organizando a roupa de cama antes do atendimento",
    phone: false,
  },
  {
    index: "05",
    title: "O mês fecha com margem",
    text: "Recebíveis, despesas, estoque consumido e serviços mais vendidos. O dono vê o que sobrou, não só o que entrou.",
    tags: ["Margem", "Estoque", "Relatórios"],
    img: "/landing/sv-financeiro.jpg",
    alt: "Equipe administrativa fechando os números do mês",
    phone: false,
  },
  {
    index: "06",
    title: "O ar também tem ficha e histórico",
    text: "Cadastre cada split, cassete ou janela, registre higienização, preventiva e reparo com checklist técnico e fotos antes e depois.",
    tags: ["Climatização", "Checklist", "Fotos"],
    img: "/landing/ph-equipamentos.jpg",
    alt: "Split instalado acima de um sofá em uma sala clara",
    phone: false,
  },
  {
    index: "07",
    title: "A preventiva não perde o mês",
    text: "Contrato com frequência, visitas previstas e geração de OS. O painel mostra o que vence, o que atrasou e o que já foi concluído.",
    tags: ["Contrato", "PMOC", "Recorrência"],
    img: "/landing/ph-contratos.jpg",
    alt: "Sala com sofá e ar-condicionado prontos para a manutenção preventiva",
    phone: false,
  },
];

const STEPS = [
  {
    title: "Orçamento",
    text: "Escolha as peças no catálogo, ajuste o deslocamento e envie a proposta com validade.",
  },
  {
    title: "Aprovação",
    text: "O cliente abre o link, revisa o escopo e aprova. A OS nasce preenchida, sem redigitação.",
  },
  {
    title: "Produção",
    text: "A equipe avança as etapas, anexa fotos e registra materiais. O status macro acompanha cada peça.",
  },
  {
    title: "Entrega",
    text: "Registre a entrega, receba o saldo e feche o mês com margem, ticket médio e histórico do cliente.",
  },
];

const STORIES = [
  {
    tag: "Gestão",
    date: "08 jan 2026",
    read: "6 min",
    title: "Como precificar higienização sem perder margem",
    text: "Deslocamento, produtos e tempo de equipe: o que entra na conta antes de mandar o orçamento.",
    img: "/landing/story-preco.jpg",
  },
  {
    tag: "Operação",
    date: "21 dez 2025",
    read: "5 min",
    title: "Lavagem e reforma na mesma OS: como organizar",
    text: "Quando a peça precisa dos dois serviços, a ordem certa evita retrabalho e cliente sem resposta.",
    img: "/landing/story-fotos.jpg",
  },
  {
    tag: "Qualidade",
    date: "12 dez 2025",
    read: "4 min",
    title: "O que fotografar antes e depois (e por quê)",
    text: "Um registro simples protege a equipe, documenta o estado do tecido e ajuda na hora de cobrar.",
    img: "/landing/story-os.jpg",
  },
  {
    tag: "Financeiro",
    date: "28 nov 2025",
    read: "7 min",
    title: "Do orçamento ao PIX: fechando o mês sem planilha",
    text: "Recebíveis, despesas e retirada do dono em contas separadas para saber o que sobrou de verdade.",
    img: "/landing/story-pix.jpg",
  },
];

const FAQ = [
  {
    q: "O Lavô serve para uma empresa pequena?",
    a: "Sim. O plano Solo existe para quem trabalha sozinho ou com uma pessoa. Você começa pelo orçamento e pela agenda e adiciona equipe e estoque quando crescer.",
  },
  {
    q: "Preciso instalar algum aplicativo?",
    a: "Não. O Lavô abre no navegador do computador e do celular. No campo, o técnico usa a mesma conta e a mesma OS, com fotos e checklist.",
  },
  {
    q: "Como funciona o teste?",
    a: "São 14 dias no plano Equipe, sem cartão. Você entra com dados de demonstração ou cadastra sua empresa e começa do zero. Nada é cobrado no teste.",
  },
  {
    q: "Consigo migrar meus clientes e serviços?",
    a: "Sim. O catálogo e os clientes podem ser importados no onboarding assistido. Também é possível começar com o catálogo padrão de estofados e ajustar os preços.",
  },
  {
    q: "Meus dados e as fotos ficam seguros?",
    a: "Cada empresa vê apenas os próprios dados. Fotos ficam em armazenamento privado, com link temporário, e o acesso é separado por papel. A exclusão de cliente mantém um arquivo de 30 dias antes do expurgo.",
  },
  {
    q: "O Lavô cobra por ordem de serviço?",
    a: "Não. O plano é por empresa e inclui uma franquia de OS e usuários. Você acompanha o uso dentro do painel e faz upgrade só quando precisar.",
  },
  {
    q: "O Lavô serve para empresa de ar-condicionado?",
    a: "Sim. A mesma conta organiza equipamentos, orçamentos, OS com checklist técnico, agenda, estoque de gás e peças e contratos de manutenção preventiva.",
  },
  {
    q: "Como funciona o contrato preventivo e o PMOC?",
    a: "Você define frequência, equipamentos cobertos e valor. O Lavô gera as visitas previstas, abre a OS da próxima visita e mantém o histórico para o relatório de PMOC. A validação legal fica com o responsável técnico habilitado.",
  },
  {
    q: "Consigo controlar gás e peças de ar-condicionado?",
    a: "Sim. Gás R32 e R410A, filtros, capacitores e materiais de instalação entram no estoque e podem ser baixados por OS e por equipamento.",
  },
];

const PLANS: Array<{
  name: string;
  price: string;
  features: string[];
  featured?: boolean;
}> = [
  {
    name: "Solo",
    price: "R$ 59",
    features: ["1 usuário", "100 ordens por mês", "Clientes, agenda e orçamento", "Link público de aprovação"],
  },
  {
    name: "Equipe",
    price: "R$ 119",
    featured: true,
    features: ["5 usuários", "Ordens ilimitadas", "Climatização e contratos", "Rotas, estoque e financeiro"],
  },
  {
    name: "Pro",
    price: "R$ 219",
    features: ["15 usuários", "Múltiplas unidades", "Climatização e PMOC", "Relatórios avançados e integrações"],
  },
];

function Ink({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="lv-ink" style={{ "--i": index } as CSSProperties}>
          {word}
          {index === words.length - 1 ? <span className="lv-statement__dot" aria-hidden="true" /> : null}
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}

export default function LandingPage() {
  return (
    <div className="lv-page">
      <LiquidLoader />
      <LandingNav />
      <LandingMotion />

      <main>
        {/* ------------------------------------------------------------ hero */}
        <section id="topo" className="lv-hero-wipe">
          <PendulumWipeHero
            beforeImage="/landing/header-sujo.jpg"
            afterImage="/landing/header-limpo.jpg"
            questions={["SOFÁ E AR\nSUJOS?", "CHEIRO DE\nGUARDADO?", "MANCHA QUE\nNÃO SAI?"]}
            answers={["A GENTE\nLAVA.", "HIGIENIZA\nE SECA.", "VOLTA A\nSER NOVO."]}
            tagline="Higienização de estofados e manutenção de ar-condicionado, com o sistema que organiza do orçamento à entrega."
          />
        </section>

        {/* ------------------------------------------------------- manifesto */}
        <section id="manifesto" className="lv-statement">
          <div className="lv-wrap">
            <h2 className="lv-statement__head lv-split">
              <Ink text={WORDS.join(" ")} />
            </h2>

            <div className="lv-statement__grid">
              <p className="lv-statement__body lv-reveal">
                O Lavô junta <strong>cadastro, orçamento, agenda, produção, fotos, estoque e financeiro</strong> em uma
                base só. A mesma informação acompanha a peça do primeiro contato à entrega — sem redigitar, sem perder
                prazo e sem planilha paralela.
              </p>
              <nav className="lv-statement__links lv-reveal" aria-label="Atalhos da landing">
                <a href="#produto">
                  Ver o app por dentro <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <a href="#como-funciona">
                  Como funciona <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <a href="#historias">
                  Histórias e conteúdo <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <a href="#contato">
                  Falar com a gente <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </nav>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- produto */}
        <section id="produto" className="lv-work">
          <div className="lv-work__stage">
            <div className="lv-work__head">
              <h2 className="lv-section-title">
                O app por <span className="lv-nowrap">dentro<span className="lv-dot" /></span>
              </h2>
              <p className="lv-section-copy">
                Cinco telas que mostram a operação inteira. Todas com dados de demonstração do Lavô.
              </p>
            </div>

            <div className="lv-work__window">
              <div className="lv-work__track">
                {CASES.map((entry) => (
                  <article className={`lv-case${entry.phone ? " lv-case--phone" : ""}`} key={entry.num}>
                    <div className="lv-case__frame">
                      <div className="lv-case__img">
                        <img
                          src={entry.img}
                          alt={entry.alt}
                          width={entry.width}
                          height={entry.height}
                          loading="eager"
                          fetchPriority={entry.num === "01" ? "auto" : "low"}
                          decoding="async"
                        />
                      </div>
                      <span className="lv-case__overlay" aria-hidden="true" />
                      <span className="lv-case__tag">{entry.tag}</span>
                      <div className="lv-case__meta">
                        <div>
                          <h3 className="lv-case__title">{entry.title}</h3>
                          <p className="lv-case__desc">{entry.desc}</p>
                        </div>
                        <span className="lv-case__num">{entry.num}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- módulos */}
        <section id="modulos" className="lv-modules">
          <div className="lv-modules__stage">
            <div className="lv-modules__head">
              <h2 className="lv-section-title">
                Uma operação, oito módulos<span className="lv-dot" />
              </h2>
              <p>Cadastre uma vez. A mesma base alimenta estofados, climatização, agenda, estoque e caixa.</p>
            </div>

            <div className="lv-mod-deck">
              {MODULES.map((module, index) => {
                const Icon = module.icon;
                return (
                  <article className="lv-mod-card" key={module.title}>
                    <img className="lv-mod-card__img" src={module.img} alt={module.alt} loading="lazy" />
                    <span className="lv-mod-card__shade" aria-hidden="true" />
                    <div className="lv-mod-card__content">
                      <div className="lv-mod-card__top">
                        <span className="lv-mod-card__num">MÓDULO {String(index + 1).padStart(2, "0")}</span>
                        <span className="lv-mod-card__icon">
                          <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                        </span>
                      </div>
                      <h3>{module.title}</h3>
                      <p>{module.text}</p>
                      <div className="lv-mod-card__tags">
                        {module.tags.map((tag) => (
                          <span key={tag}>{tag}</span>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------- recursos */}
        <section id="recursos" className="lv-services">
          <div className="lv-wrap lv-services__head">
            <h2 className="lv-section-title">
              O que o Lavô resolve<span className="lv-dot" />
            </h2>
            <p className="lv-section-copy">
              Cinco momentos da operação que deixam de depender de memória, caderno ou planilha.
            </p>
          </div>

          <div className="lv-deck">
            {SERVICES.map((service, index) => (
              <article
                className={`lv-service${service.phone ? " lv-service--phone" : ""}`}
                key={service.index}
                style={{ "--si": index } as CSSProperties}
              >
                <div className="lv-service__shade" aria-hidden="true" />
                <div className="lv-service__copy">
                  <span className="lv-service__index">{service.index}</span>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                  <div className="lv-service__tags">
                    {service.tags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                </div>
                <div className="lv-service__shot">
                  <img src={service.img} alt={service.alt} loading="lazy" />
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------ método */}
        <section id="como-funciona" className="lv-method">
          <div className="lv-method__stage">
            <div className="lv-wrap">
              <div className="lv-method__head">
                <h2 className="lv-section-title">
                  Como funciona<span className="lv-dot" />
                </h2>
                <p className="lv-section-copy">
                  Um ciclo de quatro passos. O quarto é o que a maioria dos sistemas esquece: o cliente volta.
                </p>
              </div>

              <div className="lv-method__grid">
                <div className="lv-ring" aria-hidden="true">
                  <svg className="lv-ring__svg" viewBox="0 0 100 100">
                    <circle className="lv-ring__track" cx="50" cy="50" r="47" pathLength="1" />
                    <circle className="lv-ring__arc" cx="50" cy="50" r="47" pathLength="1" />
                  </svg>
                  <span className="lv-station" data-active="true" style={{ top: "3%", left: "50%" }} />
                  <span className="lv-station" data-active="false" style={{ top: "50%", left: "97%" }} />
                  <span className="lv-station" data-active="false" style={{ top: "97%", left: "50%" }} />
                  <span className="lv-station" data-active="false" style={{ top: "50%", left: "3%" }} />
                  <span className="lv-ring__label" data-pos="0">Orçar</span>
                  <span className="lv-ring__label" data-pos="1">Aprovar</span>
                  <span className="lv-ring__label" data-pos="2">Produzir</span>
                  <span className="lv-ring__label" data-pos="3">Entregar</span>
                </div>

                <div className="lv-steps">
                  {STEPS.map((step, index) => (
                    <article className="lv-step" data-state={index === 0 ? "active" : index === 1 ? "next" : "idle"} key={step.title}>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------- planos */}
        <section id="planos" className="lv-pricing">
          <div className="lv-wrap">
            <div className="lv-pricing__head">
              <div>
                <p className="lv-eyebrow">Planos</p>
                <h2 className="lv-section-title" style={{ marginTop: 14 }}>
                  Comece pequeno. Cresça com o Lavô<span className="lv-dot" />
                </h2>
              </div>
              <p>
                14 dias grátis no plano Equipe, sem cartão. Depois, escolha o tamanho da sua operação e mude de plano
                quando quiser.
              </p>
            </div>

            <div className="lv-plan-grid">
              {PLANS.map((plan) => (
                <article className={`lv-plan${plan.featured ? " lv-plan--featured" : ""}`} key={plan.name}>
                  <div className="lv-plan__top">
                    <h3>{plan.name}</h3>
                    {plan.featured ? <span className="lv-plan__badge">Recomendado</span> : null}
                  </div>
                  <p className="lv-plan__price">
                    {plan.price}
                    <small>/mês</small>
                  </p>
                  <ul>
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  <a className={`lv-btn ${plan.featured ? "lv-btn--mint" : ""}`} href="/cadastro">
                    Começar grátis
                  </a>
                </article>
              ))}
            </div>

            <p className="lv-pricing__note">
              Valores mensais de demonstração. O teste não pede cartão e você pode cancelar quando quiser.{" "}
              <a href="/entrar">Já tem conta? Entrar</a>.
            </p>
          </div>
        </section>

        {/* ------------------------------------------------------------ sobre */}
        <section id="sobre" className="lv-studio">
          <div className="lv-wrap">
            <div className="lv-studio__head">
              <h2 className="lv-section-title">
                Feito para quem trabalha<span className="lv-dot" />
              </h2>
              <p className="lv-studio__lead">
                Menos tempo montando proposta e procurando endereço. Mais tempo com a peça, com a equipe e com o cliente.
              </p>
            </div>

            <div className="lv-stats">
              <div className="lv-stat">
                <strong>3×</strong>
                <span>mais rápido para montar e enviar um orçamento</span>
              </div>
              <div className="lv-stat">
                <strong>98%</strong>
                <span>das ordens entregues dentro do prazo combinado*</span>
              </div>
              <div className="lv-stat">
                <strong>6</strong>
                <span>módulos na mesma base de dados</span>
              </div>
              <div className="lv-stat">
                <strong>1</strong>
                <span>lugar para orçamento, produção, caixa e histórico</span>
              </div>
            </div>

            <div className="lv-collage">
              <figure className="lv-shot lv-shot--1">
                <img src="/landing/st-sala.jpg" alt="Sala de estar clean com sofá e iluminação natural" loading="lazy" />
              </figure>
              <figure className="lv-shot lv-shot--2">
                <img src="/landing/st-lounge.jpg" alt="Lounge aconchegante com sofá e plantas" loading="lazy" />
              </figure>
              <figure className="lv-shot lv-shot--3">
                <img src="/landing/st-oficina.jpg" alt="Fábrica de tecidos e insumos para estofados" loading="lazy" />
              </figure>
              <figure className="lv-shot lv-shot--4">
                <img src="/landing/st-marcenaria.jpg" alt="Marcenaria trabalhando a estrutura de um móvel" loading="lazy" />
              </figure>
              <figure className="lv-shot lv-shot--5">
                <img src="/landing/st-luz.jpg" alt="Sala ampla e iluminada com sofás" loading="lazy" />
              </figure>
              <div className="lv-collage__card">
                <div>
                  <p className="lv-eyebrow" style={{ color: "var(--mint)" }}>
                    Depoimento
                  </p>
                  <p style={{ marginTop: 12 }}>
                    “O caderno era o cérebro da operação. Hoje a equipe abre a OS no celular e o cliente vê o mesmo que
                    a gente.”
                  </p>
                  <small>Fernanda Souza · Estofados Nimbus (demonstração)</small>
                </div>
                <a className="lv-link" href="/cadastro" style={{ color: "var(--mint)" }}>
                  Começar grátis <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------- histórias */}
        <section id="historias" className="lv-stories">
          <div className="lv-wrap">
            <div className="lv-stories__head">
              <h2 className="lv-section-title">
                Na prática<span className="lv-dot" />
              </h2>
              <a className="lv-link" href="#contato">
                Receber conteúdo <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>

            <div className="lv-stories__grid">
              <div className="lv-stories__frame" data-active="0">
                {STORIES.map((story, index) => (
                  <div className="lv-stories__shot" data-i={index} key={story.title}>
                    <img src={story.img} alt="" loading="eager" />
                  </div>
                ))}
                <div className="lv-stories__caption" aria-hidden="true">
                  {STORIES.map((story, index) => (
                    <span data-i={index} key={story.title}>
                      <small>
                        {String(index + 1).padStart(2, "0")} / {String(STORIES.length).padStart(2, "0")} · {story.tag}
                      </small>
                      {story.title}
                    </span>
                  ))}
                </div>
              </div>

              <div className="lv-stories__list">
                {STORIES.map((story, index) => (
                  <a className={`lv-story${index === 0 ? " is-active" : ""}`} href="#contato" data-index={index} key={story.title}>
                    <div className="lv-story__meta">
                      <strong>{story.tag}</strong>
                      <span>·</span>
                      <span>{story.date}</span>
                      <span>·</span>
                      <span>{story.read}</span>
                    </div>
                    <h3>{story.title}</h3>
                    <p>{story.text}</p>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------------- faq */}
        <section id="faq" className="lv-faq">
          <div className="lv-wrap lv-faq__grid">
            <div>
              <p className="lv-eyebrow">Antes de começar</p>
              <h2 className="lv-section-title" style={{ marginTop: 14 }}>
                Perguntas justas<span className="lv-dot" />
              </h2>
            </div>
            <div className="lv-faq__list">
              {FAQ.map((item) => (
                <details key={item.q}>
                  <summary>
                    {item.q}
                    <span className="lv-faq__mark" aria-hidden="true" />
                  </summary>
                  <p className="lv-faq__answer">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------- contato */}
        <section id="contato" className="lv-contact">
          <div className="lv-wrap">
            <div className="lv-contact__head">
              <h2 className="lv-contact__title">
                Vamos começar<span className="lv-dot" />
              </h2>
              <p className="lv-section-copy" style={{ color: "rgb(7 17 15 / 0.68)" }}>
                Conte como é a sua operação. A gente mostra o Lavô com os seus serviços, não com um exemplo genérico.
              </p>
            </div>

            <div className="lv-contact__grid">
              <div className="lv-contact__copy">
                <p>
                  Um humano lê cada mensagem e responde em até dois dias úteis. Se preferir, crie sua conta e comece
                  agora — o teste de 14 dias não pede cartão.
                </p>
                <a className="lv-contact__email" href="mailto:contato@lavoservicos.com.br">
                  contato@lavoservicos.com.br
                </a>
                <div className="lv-contact__places">
                  <div>
                    <strong>Salvador</strong>
                    Atendimento em todo o Brasil
                  </div>
                  <div>
                    <strong>Seg a sex</strong>
                    9h às 18h · BRT
                  </div>
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 28 }}>
                  <a className="lv-btn lv-btn--ink" href="/cadastro" style={{ color: "var(--cream)" }}>
                    Criar conta grátis
                  </a>
                  <a className="lv-btn" href="/entrar" style={{ borderColor: "rgb(7 17 15 / 0.25)", color: "var(--ink)" }}>
                    Entrar no app
                  </a>
                </div>
              </div>

              <ContactForm />
            </div>
          </div>
        </section>
      </main>

      {/* ------------------------------------------------------------- footer */}
      <footer className="lv-footer">
        <div className="lv-wrap">
          <div className="lv-footer__top">
            <p className="lv-footer__bye">
              Lavô<span className="lv-footer__period" aria-hidden="true" />
            </p>
            <a className="lv-link lv-footer__cta" href="/cadastro" style={{ color: "var(--mint)" }}>
              Começar grátis <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>

          <div className="lv-footer__grid">
            <nav className="lv-footer__col" aria-label="Rodapé">
              <p className="lv-footer__label">Explore</p>
              <a href="#produto">Produto</a>
              <a href="#recursos">Recursos</a>
              <a href="#como-funciona">Como funciona</a>
              <a href="#historias">Histórias</a>
              <a href="#faq">Perguntas</a>
            </nav>

            <div className="lv-footer__col">
              <p className="lv-footer__label">Conta</p>
              <a href="/entrar">Entrar</a>
              <a href="/cadastro">Criar conta</a>
              <a href="/site#contato">Falar com vendas</a>
              <a href="/ajuda">Ajuda</a>
            </div>

            <div className="lv-footer__col">
              <p className="lv-footer__label">Siga</p>
              <a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">
                Instagram
              </a>
              <a href="https://www.linkedin.com/" target="_blank" rel="noopener noreferrer">
                LinkedIn
              </a>
              <a href="https://www.youtube.com/" target="_blank" rel="noopener noreferrer">
                YouTube
              </a>
            </div>

            <div className="lv-footer__news">
              <h3>Novidades do Lavô, uma vez por mês.</h3>
              <p>Ideias de operação, produto e gestão para quem cuida de estofados e ar-condicionado.</p>
              <NewsletterForm />
            </div>
          </div>

          <div className="lv-footer__bottom">
            <span>© 2026 Lavô · Feito para quem cuida de estofados e ar-condicionado.</span>
            <span style={{ display: "inline-flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              <a href="/termos">Termos</a>
              <a href="/privacidade">Privacidade</a>
              <a href="#topo">Voltar ao topo ↑</a>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
