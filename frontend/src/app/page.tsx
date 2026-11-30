import Link from "next/link";
import { ArrowRight, ShoppingBag, UserRound } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";

export default function Home() {
  const card =
    "group flex items-center gap-4 rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-accent";
  return (
    <AuthFrame>
      <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight">Welcome to MallT</h1>
      <p className="mt-1 text-sm text-muted-foreground">Staff and customers sign in from here.</p>
      <div className="mt-6 space-y-3">
        <Link className={card} href="/login">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <UserRound className="size-5" aria-hidden />
          </span>
          <span className="flex-1">
            <span className="block font-semibold">Staff sign in</span>
            <span className="block text-xs text-muted-foreground">Stores, malls and the platform owner</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
        <Link className={card} href="/account/login">
          <span className="flex size-10 items-center justify-center rounded-lg bg-secondary">
            <ShoppingBag className="size-5" aria-hidden />
          </span>
          <span className="flex-1">
            <span className="block font-semibold">Customer sign in</span>
            <span className="block text-xs text-muted-foreground">Your orders and pickup codes</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
      </div>
    </AuthFrame>
  );
}
