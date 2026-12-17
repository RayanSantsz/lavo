import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, LifeBuoy, MessageCircle, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";

export const metadata: Metadata = { title: "Ajuda" };

export default function HelpPage() {
  return (
    <div className="flex flex-col gap-5 pb-4">
      <div>
        <p className="label-eyebrow">Suporte</p>
        <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Central de ajuda</h1>
        <p className="mt-1 text-body text-fg-soft">Guia rápido para a operação do dia a dia.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[
          {
            icon: BookOpen,
            title: "Comece pelo orçamento",
            text: "Cadastre o cliente, monte os itens no catálogo, defina a validade e envie o link por WhatsApp. A aprovação vira OS sem redigitar.",
            href: "/orcamentos/novo",
            cta: "Criar orçamento",
          },
          {
            icon: MessageCircle,
            title: "Acompanhe a produção",
            text: "Cada peça tem etapa, fotos antes/depois e responsável. O status macro da OS é recalculado conforme os itens avançam.",
            href: "/ordens",
            cta: "Ver ordens",
          },
          {
            icon: ShieldCheck,
            title: "Privacidade e LGPD",
            text: "Fotos e endereços têm acesso restrito à empresa. A exclusão de cliente arquiva os dados por 30 dias antes do expurgo. Veja como tratamos os dados e as condições de uso.",
            href: "/privacidade",
            cta: "Política de privacidade",
          },
          {
            icon: LifeBuoy,
            title: "Fale com o suporte",
            text: "Em breve o canal de atendimento estará disponível. Enquanto isso, use o e-mail de contato da sua empresa.",
            href: "mailto:suporte@lavo.com.br",
            cta: "Enviar e-mail",
          },
        ].map((item) => (
          <Card key={item.title} className="flex flex-col gap-2 p-5">
            <span className="flex size-10 items-center justify-center rounded-field bg-accent-soft text-accent">
              <item.icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h2 className="mt-1 text-heading font-bold text-fg">{item.title}</h2>
            <p className="text-body text-fg-soft">{item.text}</p>
            <Link href={item.href} className="mt-2 inline-flex items-center gap-1 text-caption font-semibold text-accent hover:underline">
              {item.cta}
            </Link>
          </Card>
        ))}
      </div>

      <p className="text-caption text-fg-muted">
        Documentos legais:{" "}
        <Link href="/termos" className="font-semibold text-accent hover:underline">
          Termos de uso
        </Link>{" "}
        ·{" "}
        <Link href="/privacidade" className="font-semibold text-accent hover:underline">
          Política de privacidade
        </Link>
      </p>

      <LinkButton href="/" variant="secondary" className="self-start">
        Voltar ao início
      </LinkButton>
    </div>
  );
}
