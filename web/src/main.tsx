import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@/app/app.css";

// Tema aplicado antes da primeira pintura para evitar piscar no tema errado.
try {
  const tema = localStorage.getItem("lavo-theme");
  if (tema === "dark" || tema === "light") document.documentElement.dataset.theme = tema;
} catch {
  // armazenamento indisponível
}

const raiz = document.getElementById("root");
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
