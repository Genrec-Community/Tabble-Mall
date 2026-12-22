import { Suspense, type ReactNode } from "react";
import { LuxTheme } from "@/components/customer/lux";
import { CustomerSessionProvider } from "@/lib/auth/customer-session";

export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return (
    <CustomerSessionProvider>
      <div className="lux lux-canvas flex min-h-dvh flex-col bg-background text-foreground">
        <LuxTheme />
        <Suspense>{children}</Suspense>
      </div>
    </CustomerSessionProvider>
  );
}
