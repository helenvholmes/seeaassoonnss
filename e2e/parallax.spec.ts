import { expect, test } from "@playwright/test";

// Parallax photos on a season page. The screen-wide photo layer must never widen the
// page: an absolute layer, clipped only by the frame's overflow, made published pages
// scroll sideways in Firefox. Fixture in src/app/e2e.

test.describe("parallax photo", () => {
  for (const width of [1300, 2000]) {
    test(`stays inside its box and never scrolls the page sideways (${width} px screen)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("e2e/reader-parallax");
      const layer = page.locator(".parallax-layer");
      const tops: number[] = [];
      for (const y of [300, 900, 1500]) {
        await page.mouse.wheel(0, y - (await page.evaluate(() => window.scrollY)));
        await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(y);
        await expect(layer).toHaveClass(/is-fixed/);
        const state = await page.evaluate(() => {
          const l = document.querySelector<HTMLElement>(".parallax-layer")!;
          const r = l.getBoundingClientRect();
          return { position: getComputedStyle(l).position, left: r.left, top: r.top, width: r.width, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth };
        });
        // Fixed to the screen, as wide as the screen, and the page no wider than the screen.
        expect(state.position).toBe("fixed");
        expect(Math.abs(state.left)).toBeLessThan(1);
        expect(Math.abs(state.width - state.clientWidth)).toBeLessThan(1);
        expect(state.scrollWidth).toBe(state.clientWidth);
        tops.push(state.top);
      }
      // It drifts down as the box crosses the screen, and always covers the screen's top.
      expect(tops[0]).toBeLessThan(tops[1]);
      expect(tops[1]).toBeLessThan(tops[2]);
      for (const t of tops) expect(t).toBeLessThanOrEqual(0.5);
      // Clipped to the box: just below the box, the page shows, not the photo.
      const below = await page.evaluate(() => {
        const box = document.querySelector(".photo-frame")!.getBoundingClientRect();
        const el = document.elementFromPoint(20, box.bottom + 10);
        return el?.closest(".parallax-layer") ? "photo" : "page";
      });
      expect(below).toBe("page");
    });
  }

  test("a window resized while the photo is off screen does not leave it the old size", async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto("e2e/reader-parallax");
    const layer = page.locator(".parallax-layer");
    await page.mouse.wheel(0, 900);
    await expect(layer).toHaveClass(/is-fixed/);
    // Off screen, the layer goes back to filling its box.
    await page.mouse.wheel(0, -900);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
    await expect(layer).not.toHaveClass(/is-moving/);
    // A narrower window (a browser sidebar opening, say), then back to the photo.
    await page.setViewportSize({ width: 1250, height: 900 });
    await page.mouse.wheel(0, 900);
    await expect(layer).toHaveClass(/is-fixed/);
    const state = await page.evaluate(() => {
      const r = document.querySelector(".parallax-layer")!.getBoundingClientRect();
      return { right: r.right, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth };
    });
    expect(Math.abs(state.right - state.clientWidth)).toBeLessThan(1);
    expect(state.scrollWidth).toBe(state.clientWidth);
  });
});
