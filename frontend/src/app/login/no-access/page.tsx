import Link from "next/link";
import { ShieldQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function NoAccessPage() {
  return (
    <Card className="w-full gap-5">
      <CardHeader>
        <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-brand-tint text-brand-text">
          <ShieldQuestion className="size-6" aria-hidden />
        </span>
        <CardTitle className="font-display text-2xl font-semibold tracking-tight">No access yet</CardTitle>
        <CardDescription>
          Your account is active but has no role. Ask the person who manages your team to give you one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline" size="lg" className="h-11 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
