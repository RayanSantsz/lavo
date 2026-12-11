import {
  BarChart3,
  Calendar,
  ClipboardCheck,
  CreditCard,
  FileText,
  Home,
  Package,
  Settings,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const navIconMap = {
  home: Home,
  users: Users,
  "file-text": FileText,
  "clipboard-check": ClipboardCheck,
  calendar: Calendar,
  truck: Truck,
  package: Package,
  wallet: Wallet,
  "bar-chart-3": BarChart3,
  settings: Settings,
  "credit-card": CreditCard,
} satisfies Record<string, LucideIcon>;

export type NavIconName = keyof typeof navIconMap;

export function NavIcon({
  name,
  className,
  strokeWidth = 1.8,
}: {
  name: NavIconName;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = navIconMap[name];
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
