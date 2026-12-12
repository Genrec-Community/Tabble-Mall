import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <StatusPage
      eyebrow="Page not found"
      title="We couldn't find that page."
      actions={
        <Button asChild size="lg" className="h-11 rounded-full px-6">
          <Link href="/">Go to the start</Link>
        </Button>
      }
    >
      The link may be old, or the mall or restaurant may have changed its address. If you scanned a QR code, scan it
      again.
    </StatusPage>
  );
}
