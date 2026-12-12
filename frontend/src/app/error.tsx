"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const again = retry ?? reset ?? (() => window.location.reload());
  return (
    <StatusPage
      eyebrow="Something went wrong"
      title="This page didn't load."
      actions={
        <>
          <Button size="lg" className="h-11 rounded-full px-6" onClick={() => again()}>
            Try again
          </Button>
          <Button asChild variant="outline" size="lg" className="h-11 rounded-full px-6">
            <Link href="/">Go to the start</Link>
          </Button>
        </>
      }
    >
      Nothing was lost. Try again in a moment.
    </StatusPage>
  );
}
