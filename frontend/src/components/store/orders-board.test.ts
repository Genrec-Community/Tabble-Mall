import { describe, expect, it } from "vitest";
import { AGE_LATE_MIN, AGE_WARN_MIN, ageLevel } from "@/components/store/orders-board";

describe("ageLevel", () => {
  it("turns a waiting ticket amber, then red", () => {
    expect(ageLevel(0, "paid")).toBe("ok");
    expect(ageLevel(AGE_WARN_MIN - 1, "preparing")).toBe("ok");
    expect(ageLevel(AGE_WARN_MIN, "preparing")).toBe("warn");
    expect(ageLevel(AGE_LATE_MIN, "paid")).toBe("late");
  });
  it("never marks a ready order late: it is the customer who is waited for", () => {
    expect(ageLevel(40, "ready")).toBe("ok");
  });
});
