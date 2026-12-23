import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "@/styles/globals.css";
import { RippleProvider } from "@/components/ui/ripple-provider";
import { ToastProvider } from "@/components/ui/toast";
import { getThemePreference } from "@/server/theme";
import { messages } from "@/messages/pt-BR";

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Lavô — Gestão de estofados e climatização",
    template: "%s · Lavô",
  },
  description: messages.app.description,
  applicationName: "Lavô",
  authors: [{ name: "Lavô" }],
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7f6" },
    { media: "(prefers-color-scheme: dark)", color: "#070d0d" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = await getThemePreference();

  return (
    <html lang="pt-BR" data-theme={theme} suppressHydrationWarning>
      <body className={`${manrope.variable} font-sans antialiased`}>
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-toast focus:rounded-pill focus:bg-primary focus:px-5 focus:py-3 focus:text-body focus:font-semibold focus:text-on-primary"
        >
          Pular para o conteúdo
        </a>
        <RippleProvider />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
