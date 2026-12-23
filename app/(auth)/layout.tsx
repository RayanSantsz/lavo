import { Baloo_2, Onest } from "next/font/google";
import "@/styles/landing.css";
import { AuthFrame } from "@/components/feature/auth/auth-frame";

const baloo = Baloo_2({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-baloo",
  display: "swap",
});

const onest = Onest({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-onest",
  display: "swap",
});

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${baloo.variable} ${onest.variable}`}>
      <AuthFrame>{children}</AuthFrame>
    </div>
  );
}
