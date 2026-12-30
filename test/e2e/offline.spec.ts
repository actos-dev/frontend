import { expect, test } from "@playwright/test";

/** The network is switched off and on in the real browser; nothing is mocked in the page. */
test.describe("Offline state", () => {
  const BANNER = "Can't reach the server";

  // This suite serves the production build over plain HTTP. Next's connectivity
  // check follows a same-origin redirect, which the `upgrade-insecure-requests`
  // directive would turn into an HTTPS request that this server cannot answer.
  test.use({ bypassCSP: true });

  test("keeps the page on screen, holds navigation and recovers by itself", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const title = page.getByRole("link", { name: "E2E Yolculuk Test Gönderisi" }).first();
    await expect(title).toBeVisible();
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    const banner = page.getByTestId("offline-banner");
    await expect(banner).toContainText(BANNER);
    await expect(title).toBeVisible();

    // A client navigation must wait, not fall through to the browser error page.
    await title.click();
    await page.waitForTimeout(1500);
    await expect(banner).toBeVisible();

    await context.setOffline(false);
    await expect(banner).toBeHidden({ timeout: 15000 });
    await expect(page).toHaveURL(/\/posts\/post_journey_456/);
    await expect(
      page.getByRole("heading", { name: "E2E Yolculuk Test Gönderisi" }).first(),
    ).toBeVisible();
  });

  test("offers a retry where nothing is loaded and loads after recovery", async ({
    page,
    context,
  }) => {
    await page.goto("/search");
    const input = page.getByRole("textbox", { name: "Search" });
    await expect(input).toBeVisible();
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    await input.fill("rust");

    const state = page.getByTestId("offline-state");
    await expect(state).toContainText("You're offline");
    const retry = state.getByRole("button", { name: "Try again" });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(state).toBeVisible();

    const reloaded = page.waitForResponse((response) => response.url().includes("/api/search"));
    await context.setOffline(false);
    await reloaded;
    await expect(state).toBeHidden();
    await expect(page.getByTestId("offline-banner")).toBeHidden();
  });
});
