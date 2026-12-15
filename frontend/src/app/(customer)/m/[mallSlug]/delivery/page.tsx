import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SwiggyDelivery } from "@/components/customer/swiggy-delivery";
import { loadFeatures, loadMall } from "@/lib/server-api";

export const metadata: Metadata = { title: "Order food with Swiggy · MallT" };

/** Food delivery by Swiggy for people who are not at the mall. Off unless the owner switches
 * "Delivery by Swiggy" on. */
export default async function DeliveryPage({ params }: PageProps<"/m/[mallSlug]/delivery">) {
  const { mallSlug } = await params;
  const [mall, flags] = await Promise.all([loadMall(mallSlug), loadFeatures()]);
  if (!mall || flags.swiggy_delivery !== true) notFound();
  return <SwiggyDelivery mallSlug={mall.slug} mallName={mall.name} stores={mall.stores.map((s) => s.name)} />;
}
