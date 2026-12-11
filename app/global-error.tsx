"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR" data-theme="light">
      <body style={{ margin: 0, background: "#f6f9f8", color: "#082621", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 440, textAlign: "center" }}>
            <h1 style={{ fontSize: 24, marginBottom: 8 }}>Não foi possível abrir o Lavô</h1>
            <p style={{ fontSize: 14, color: "#50655f", marginBottom: 20 }}>
              Recarregue a página. Se o problema continuar, informe o código {error.digest ?? "sem código"} ao suporte.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: 44,
                padding: "0 24px",
                borderRadius: 999,
                border: 0,
                background: "#064d45",
                color: "#fff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Tentar novamente
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
