import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SwiggyDelivery } from "@/components/customer/swiggy-delivery";
import { CustomerSessionContext, type CustomerSession } from "@/lib/auth/customer-session";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const api = vi.hoisted(() => ({
  swiggyGetStatus: vi.fn(),
  swiggyConnect: vi.fn(),
  swiggyDisconnect: vi.fn(),
  swiggyAddresses: vi.fn(),
  swiggyRestaurants: vi.fn(),
  swiggyMenu: vi.fn(),
  swiggySetCart: vi.fn(),
  swiggyPlaceOrder: vi.fn(),
  swiggyTrack: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));

const CART = {
  restaurant_id: "r1",
  restaurant_name: "Burger Hub",
  items: [{ menu_item_id: "i1", name: "Veg Burger", quantity: 1, total_paise: 12950, in_stock: true }],
  item_total_paise: 12950,
  delivery_paise: 3000,
  taxes_paise: 1025,
  to_pay_paise: 16975,
  cash_available: true,
  max_order_paise: 100000,
  can_order: true,
};

function show(status: CustomerSession["status"] = "authed") {
  const session = { status, me: null } as CustomerSession;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CustomerSessionContext.Provider value={session}>
        <SwiggyDelivery mallSlug="phoenix-pune" mallName="Phoenix Pune" stores={["Burger Hub", "Chai Point"]} />
      </CustomerSessionContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo; // jsdom has none
  for (const fn of Object.values(api)) fn.mockReset();
  api.swiggyGetStatus.mockResolvedValue({ data: { connected: true } });
  api.swiggyAddresses.mockResolvedValue({
    data: { addresses: [{ id: "addr1", line: "12 MG Road", label: "Home" }], default_address_id: "addr1", has_more: false },
  });
  api.swiggyRestaurants.mockResolvedValue({
    data: { restaurants: [{ id: "r1", name: "Burger Hub", cuisines: ["Burgers"], area: "Viman Nagar", rating: 4.3, delivery_time: "30 min", open: true, image_url: null }] },
  });
  api.swiggyMenu.mockResolvedValue({
    data: {
      restaurant_id: "r1", restaurant_name: "Burger Hub", open: true, page: 1, has_more: false,
      categories: [{
        title: "Burgers", more_on_swiggy: false,
        items: [
          { id: "i1", name: "Veg Burger", description: null, price_paise: 12950, in_stock: true, is_veg: true, customisable: false, image_url: null },
          { id: "i2", name: "Combo", description: null, price_paise: 24900, in_stock: true, is_veg: null, customisable: true, image_url: null },
        ],
      }],
    },
  });
  api.swiggySetCart.mockResolvedValue({ data: CART });
  api.swiggyTrack.mockResolvedValue({ data: { order_id: "ord-77", status: "PREPARING", title: "Preparing your order", subtitle: null, eta: "25 mins", track_url: "https://www.swiggy.com/track-order/ord-77" } });
});

describe("SwiggyDelivery", () => {
  it("asks a signed-out visitor to sign in to MallT, and calls nothing", () => {
    show("anon");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/account/login?next=%2Fm%2Fphoenix-pune%2Fdelivery");
    expect(api.swiggyGetStatus).not.toHaveBeenCalled();
  });

  it("offers to connect Swiggy and always shows the attribution", async () => {
    api.swiggyGetStatus.mockResolvedValue({ data: { connected: false } });
    api.swiggyConnect.mockReturnValue(new Promise(() => {}));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Continue with Swiggy" }));
    expect(api.swiggyConnect).toHaveBeenCalledWith({ body: { return_to: "/m/phoenix-pune/delivery" } });
    expect(screen.getByText("Powered by Swiggy")).toBeTruthy();
    expect(api.swiggyAddresses).not.toHaveBeenCalled();
  });

  it("orders only after the customer confirms the items and the total", async () => {
    api.swiggyPlaceOrder.mockResolvedValue({
      data: { order_id: "ord-77", status: "CONFIRMED", restaurant_name: "Burger Hub", total_paise: 16975, eta: "30-35 mins", track_url: "https://www.swiggy.com/track-order/ord-77" },
    });
    show();
    // The mall's first restaurant is searched on Swiggy at the default address.
    await userEvent.click(await screen.findByRole("button", { name: /Burger Hub.*Viman Nagar/ }));
    expect(api.swiggyRestaurants).toHaveBeenCalledWith({ query: { address_id: "addr1", query: "Burger Hub" } });

    // A dish with sizes or add-ons can't be added here.
    expect(await screen.findByText(/Has options: order this one in the Swiggy app/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add Combo" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add Veg Burger" }));
    await userEvent.click(screen.getByRole("button", { name: "Review 1 dish" }));
    expect(api.swiggySetCart).toHaveBeenCalledWith({
      body: { address_id: "addr1", restaurant_id: "r1", restaurant_name: "Burger Hub", items: [{ menu_item_id: "i1", quantity: 1 }] },
    });

    await userEvent.click(await screen.findByRole("button", { name: "Place order · ₹169.75 cash on delivery" }));
    expect(api.swiggyPlaceOrder).not.toHaveBeenCalled(); // not before the explicit yes
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/1 × Veg Burger from Burger Hub. You pay ₹169.75 in cash/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Place order" }));
    await waitFor(() => expect(api.swiggyPlaceOrder).toHaveBeenCalledWith({ body: { address_id: "addr1", confirmed_to_pay_paise: 16975 } }));

    expect(await screen.findByRole("heading", { name: "Order placed" })).toBeTruthy();
    expect(await screen.findByText(/Preparing your order · 25 mins/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Track on Swiggy/ }).getAttribute("href")).toBe("https://www.swiggy.com/track-order/ord-77");
    // The attribution stays with the order status, not only in the page heading.
    expect(screen.getAllByText("Powered by Swiggy").length).toBe(2);
  });

  it("does not offer to order past Swiggy's Rs 1,000 limit", async () => {
    api.swiggySetCart.mockResolvedValue({ data: { ...CART, to_pay_paise: 107625, can_order: false } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Burger Hub.*Viman Nagar/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Add Veg Burger" }));
    await userEvent.click(screen.getByRole("button", { name: "Review 1 dish" }));
    expect(await screen.findByText(/Orders placed here can be up to ₹1,000/)).toBeTruthy();
    expect((screen.getByRole("button", { name: /Place order/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
