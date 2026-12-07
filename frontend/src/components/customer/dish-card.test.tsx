import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DishCard } from "@/components/customer/dish-card";
import type { PublicProductOut } from "@/lib/api";

const burger = {
  id: "p1",
  name: "Cheese Burger",
  description: null,
  diet: "veg",
  image_url: null,
  available: true,
  unavailable_reason: null,
  prep_minutes: 6,
  variants: [
    { id: "v1", name: "Regular", price_paise: 12000, available: true },
    { id: "v2", name: "Large", price_paise: 16000, available: true },
  ],
  option_groups: [],
} as unknown as PublicProductOut;

describe("DishCard for a dish with sizes or add-ons", () => {
  for (const layout of ["row", "tile"] as const) {
    it(`shows how many are in the cart (${layout})`, () => {
      const onOpen = vi.fn();
      const onQuantity = vi.fn();
      render(<DishCard layout={layout} product={burger} hint="Burgers" canOrder quantity={2} onOpen={onOpen} onQuantity={onQuantity} />);
      expect(screen.getByRole("group", { name: "Cheese Burger quantity" }).textContent).toContain("2");
      // One more opens the choices again; one fewer takes one off without a sheet.
      fireEvent.click(screen.getByRole("button", { name: "One more Cheese Burger" }));
      expect(onOpen).toHaveBeenCalledWith(burger);
      expect(onQuantity).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "One fewer Cheese Burger" }));
      expect(onQuantity).toHaveBeenCalledWith(burger, 1);
    });
  }

  it("opens the choices on the first add", () => {
    const onOpen = vi.fn();
    render(<DishCard product={burger} hint="Burgers" canOrder quantity={0} onOpen={onOpen} onQuantity={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Cheese Burger" }));
    expect(onOpen).toHaveBeenCalledWith(burger);
  });
});
