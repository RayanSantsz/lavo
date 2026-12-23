"use client";

import { useState } from "react";

const CONTACT_EMAIL = "contato@lavoservicos.com.br";

function openMailto(subject: string, body: string) {
  window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function ContactForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const company = String(data.get("company") ?? "").trim();
    const need = String(data.get("need") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    if (name.length < 2 || !email.includes("@") || message.length < 8) {
      setError("Preencha seu nome, um e-mail válido e conte um pouco sobre o projeto.");
      return;
    }
    setError(null);
    openMailto(
      `Contato pelo site — ${name}`,
      [
        `Nome: ${name}`,
        `E-mail: ${email}`,
        company ? `Empresa: ${company}` : "",
        `Assunto: ${need}`,
        "",
        message,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    setSent(true);
  }

  if (sent) {
    return (
      <div className="lv-form" role="status">
        <p className="lv-form__success">
          Abrimos seu aplicativo de e-mail com a mensagem pronta para envio. Se nada abrir, escreva direto para{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} style={{ textDecoration: "underline" }}>
            {CONTACT_EMAIL}
          </a>
          . Enquanto isso, você já pode{" "}
          <a href="/cadastro" style={{ textDecoration: "underline" }}>
            criar sua conta
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <form className="lv-form" onSubmit={onSubmit} noValidate>
      <div className="lv-field">
        <label htmlFor="lv-name">Seu nome</label>
        <input id="lv-name" name="name" autoComplete="name" required />
      </div>
      <div className="lv-field">
        <label htmlFor="lv-email">E-mail</label>
        <input id="lv-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="lv-field">
        <label htmlFor="lv-company">Empresa</label>
        <input id="lv-company" name="company" autoComplete="organization" />
      </div>
      <div className="lv-field">
        <label htmlFor="lv-need">O que você precisa?</label>
        <select id="lv-need" name="need" defaultValue="sistema">
          <option value="sistema">Quero conhecer o sistema</option>
          <option value="higienizacao">Higienização de estofados</option>
          <option value="reforma">Reforma de estofados</option>
          <option value="parceria">Parceria / indicação</option>
        </select>
      </div>
      <div className="lv-field lv-field--full">
        <label htmlFor="lv-message">Conte um pouco sobre a operação</label>
        <textarea id="lv-message" name="message" required placeholder="Quantas OS por mês, quantos técnicos, o que mais pesa hoje…" />
      </div>
      {error ? (
        <p className="lv-form__success lv-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="lv-form__actions">
        <button type="submit" className="lv-btn lv-btn--mint">
          Enviar mensagem
        </button>
        <p className="lv-form__note">Abrirá seu aplicativo de e-mail com a mensagem preenchida.</p>
      </div>
    </form>
  );
}

export function NewsletterForm() {
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <p className="lv-footer__label" role="status" style={{ color: "var(--mint)" }}>
        Abrimos seu e-mail para confirmar a inscrição.
      </p>
    );
  }

  return (
    <form
      className="lv-news-form"
      onSubmit={(event) => {
        event.preventDefault();
        const email = String(new FormData(event.currentTarget).get("newsletter") ?? "").trim();
        if (!email.includes("@")) return;
        openMailto("Quero receber novidades do Lavô", `Cadastre este e-mail na lista de novidades: ${email}`);
        setSent(true);
      }}
    >
      <label htmlFor="lv-news" className="sr-only" style={{ position: "absolute", left: "-9999px" }}>
        Seu e-mail
      </label>
      <input id="lv-news" name="newsletter" type="email" required placeholder="Seu e-mail" autoComplete="email" />
      <button type="submit" aria-label="Assinar novidades">
        ↗
      </button>
    </form>
  );
}
