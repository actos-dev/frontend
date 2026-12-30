import { expect, test } from "@playwright/test";

const MOCK_API_URL = `http://127.0.0.1:${process.env.MOCK_API_PORT || 3199}`;

test("replaces a post's image through the web proxy", async ({
  context,
  page,
  request,
  baseURL,
  isMobile,
}) => {
  if (!baseURL) throw new Error("Playwright base URL is required");
  const token = `e2e-release-edit-${isMobile}-${Date.now()}`;
  await context.addCookies([{ name: "actos_token", value: token, url: baseURL }]);
  await page.goto("/posts/post_edit_e2e/edit");

  await page.getByRole("button", { name: "Remove image 1" }).click();
  // Together above the 10 MB a Next.js proxy buffers by default.
  const image = (name: string) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.alloc(6 * 1024 * 1024, "x"),
  });
  await page.getByTestId("image-file-input").setInputFiles([image("a.png"), image("b.png")]);
  await page.getByTestId("update-button").click();

  await expect(page).toHaveURL(/\/posts\/post_edit_e2e/);
  await expect(page).not.toHaveURL(/\/edit$/);
  await expect(page.getByTestId("post-edited-indicator")).toBeVisible();

  const sent = await (await request.get(`${MOCK_API_URL}/__last-edit?token=${token}`)).json();
  expect(sent.contentType).toContain("multipart/form-data");
  expect(sent.bytes).toBeGreaterThan(12 * 1024 * 1024);
  expect(sent.text).toContain('name="payload"');
  expect(sent.text).toContain('"remove_attachment_ids":["f_e2e_existing"]');
  expect(sent.text).toContain('name="files"; filename="a.png"');
  expect(sent.text).toContain('name="files"; filename="b.png"');
});
