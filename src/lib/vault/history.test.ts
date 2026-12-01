import { describe, expect, it } from "vitest";
import { changedLines } from "./history";

describe("page history diff", () => {
  it("marks lines of the old version that are not in the current one", () => {
    const old = "# Plan\n- keep lemon\n- move beds\nBudget: 10k";
    const now = "# Plan\n- keep lemon\n- move beds north\nBudget: 10k\nNew line";
    expect([...changedLines(old, now)]).toEqual([2]);
    expect([...changedLines(now, old)]).toEqual([2, 4]);
    expect(changedLines("same", "same").size).toBe(0);
  });
});
