import { describe, expect, it } from "vitest";
import { matchJump } from "@/components/quick-jump";

const ITEMS = [
  { href: "/a", label: "Orders", group: "Burger Hub" },
  { href: "/b", label: "Bill & KOT design", group: "Burger Hub" },
  { href: "/c", label: "Chai Point", group: "Stores", hint: "Demo Mall" },
  { href: "/d", label: "Big Bowl", group: "Stores", hint: "Demo Mall" },
];
const names = (q: string) => matchJump(ITEMS, q).map((i) => i.label);

describe("matchJump", () => {
  it("shows everything until something is typed", () => {
    expect(names("")).toHaveLength(4);
  });
  it("needs every word, in the name, group or hint", () => {
    expect(names("demo chai")).toEqual(["Chai Point"]);
    expect(names("pizza")).toEqual([]);
  });
  it("puts names that start with the text first", () => {
    expect(names("b")[0]).toBe("Bill & KOT design");
    expect(names("bu")).toEqual(["Orders", "Bill & KOT design"]);
  });
});
