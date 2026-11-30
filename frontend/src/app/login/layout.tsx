import { Suspense, type ReactNode } from "react";
import { AuthFrame } from "@/components/auth-frame";
import { StaffSessionProvider } from "@/lib/auth/staff-session";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <StaffSessionProvider>
      <AuthFrame>
        <Suspense>{children}</Suspense>
      </AuthFrame>
    </StaffSessionProvider>
  );
}
