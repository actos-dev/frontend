import { expect, test } from "@playwright/test";

test("restores sidebar following and post saves after reloading", async ({
  context,
  page,
  baseURL,
  isMobile,
}) => {
  test.skip(isMobile, "The right rail is a desktop slot");
  if (!baseURL) throw new Error("Playwright base URL is required");
  await context.addCookies([{ name: "actos_token", value: "e2e-release-follow", url: baseURL }]);
  await page.goto("/");

  const follow = page.locator('[aria-labelledby="rail-new-actors"]').getByTestId("follow-button");
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/actions/follow")),
    follow.click(),
  ]);
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  const save = page.getByTestId("post-save-btn").first();
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/actions/save")),
    save.click(),
  ]);
  await expect(save).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await follow.click();
  await save.click();
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("previews a notification reply and opens its permalink", async ({
  context,
  page,
  baseURL,
  isMobile,
}) => {
  if (!baseURL) throw new Error("Playwright base URL is required");
  await context.addCookies([
    { name: "actos_token", value: `e2e-release-inbox-${isMobile}`, url: baseURL },
  ]);
  await page.goto("/inbox");
  const preview = page.getByTestId("notification-excerpt");
  await expect(preview).toHaveText("A previewable reply from the inbox.");
  await preview.click();
  await expect(page).toHaveURL(/\/posts\/post_journey_456\/comments\/c_e2e_inbox_reply$/);
  await expect(page.getByText("A previewable reply from the inbox.")).toBeVisible();
  await expect(page.getByTestId("attachment-item").locator("img")).toHaveAttribute(
    "src",
    /apple-touch-icon/,
  );

  const reload = await page.reload();
  expect(reload?.status()).toBe(200);
  await expect(page.getByText("A previewable reply from the inbox.")).toBeVisible();
  await expect(page.getByTestId("attachment-item")).toBeVisible();

  const legacy = await page.goto("/posts/c_e2e_inbox_reply");
  expect(legacy?.status()).toBe(200);
  await expect(page).toHaveURL(/\/posts\/post_journey_456\/comments\/c_e2e_inbox_reply$/);
  await expect(page.getByText("A previewable reply from the inbox.")).toBeVisible();
});
