import { describe, expect, it } from "vitest";
import { panelNeedsRecentering } from "./panels-store";

describe("floating panel viewport recovery", () => {
  const viewport = { width: 1440, height: 900 };

  it("accepts a title bar that is reachable in the current viewport", () => {
    expect(panelNeedsRecentering({ x: 490, y: 170, w: 460 }, viewport)).toBe(false);
  });

  it.each([
    [{ x: 200, y: -300, w: 460 }, "above"],
    [{ x: 200, y: 899, w: 460 }, "below"],
    [{ x: -600, y: 100, w: 460 }, "left"],
    [{ x: 1500, y: 100, w: 460 }, "right"],
  ])("recenters a persisted panel stranded %s the viewport", (panel) => {
    expect(panelNeedsRecentering(panel, viewport)).toBe(true);
  });
});
