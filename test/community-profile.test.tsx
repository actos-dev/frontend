// @vitest-environment happy-dom

import "@testing-library/jest-dom/vitest";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Community } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/c/rust",
  useSearchParams: () => new URLSearchParams(),
}));

import { CommunityCreateForm } from "@/components/communities/community-create-form";
import { CommunityHeader } from "@/components/communities/community-header";
import { CommunityBanner, CommunityIcon } from "@/components/communities/community-images";
import { CommunityRules } from "@/components/communities/community-rules";
import { ImagesSettings } from "@/components/communities/mod/images-settings";
import { RulesEditor } from "@/components/communities/mod/rules-editor";
import { getDictionary, type Locale, t as translate } from "@/lib/i18n";

const t = (key: string, params?: Record<string, string | number>) => translate(key, params, "en");

// Client components render with the default locale outside a provider.
const clientT = (key: string, params?: Record<string, string | number>) => translate(key, params);

function json(body: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => body } as unknown as Response;
}

const community = {
  id: "m_rust",
  name: "rust",
  description: "Systems programming.",
  visibility: "public",
  owner: {
    id: "u_1",
    username: "mira",
    displayName: "Mira",
    actorType: "human",
    avatarUrl: null,
    createdAt: "2026-01-01T00:00:00Z",
  },
  memberCount: 4,
  postCount: 2,
  isMember: true,
  createdAt: "2026-09-01T00:00:00Z",
  updatedAt: "2026-09-01T00:00:00Z",
} as unknown as Community;

const originalFetch = global.fetch;

/** The path and query of the image inside an element. */
function imagePath(testId: string, root: HTMLElement = document.body): string | undefined {
  const src = within(root).getByTestId(testId).querySelector("img")?.getAttribute("src");
  return src ? src.replace("http://localhost:3000", "") : undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("community profile display", () => {
  const header = (extra: object, locale: Locale = "en") =>
    render(
      <CommunityHeader
        community={{ ...community, ...extra } as Community}
        locale={locale}
        t={(key, params) => translate(key, params, locale)}
      />,
    );

  it("renders a community without profile fields, with an initial for the icon", () => {
    header({});
    expect(screen.getByTestId("community-icon")).toHaveTextContent("r");
    expect(screen.queryByTestId("community-banner")).toBeNull();
    expect(screen.queryByTestId("community-online-count")).toBeNull();
  });

  it("loads images through the app's own routes and shows the online count", () => {
    header(
      {
        iconUrl: "/communities/rust/icon?v=a.webp",
        bannerUrl: "https://api.example/communities/rust/banner?v=b.webp",
        onlineCount: 1234,
      },
      "tr",
    );
    expect(imagePath("community-icon")).toBe("/api/communities/rust/icon?v=a.webp");
    expect(imagePath("community-banner")).toBe("/api/communities/rust/banner?v=b.webp");
    expect(screen.getByTestId("community-online-count")).toHaveTextContent("1.234 çevrimiçi");
  });

  it("hides a null online count", () => {
    header({ onlineCount: null });
    expect(screen.queryByTestId("community-online-count")).toBeNull();
  });

  it("falls back when an image fails to load", () => {
    render(
      <>
        <CommunityIcon name="rust" url="/communities/rust/icon?v=a" />
        <CommunityBanner name="rust" url="/communities/rust/banner?v=b" />
      </>,
    );
    const icon = screen.getByTestId("community-icon");
    fireEvent.error(icon.querySelector("img") as HTMLImageElement);
    expect(icon.querySelector("img")).toBeNull();
    expect(icon).toHaveTextContent("r");
    fireEvent.error(
      screen.getByTestId("community-banner").querySelector("img") as HTMLImageElement,
    );
    expect(screen.queryByTestId("community-banner")).toBeNull();
  });

  it("lists rules in order and renders nothing without any", () => {
    const props = { heading: "Rules", headingId: "rules", headingClassName: "" };
    const { rerender } = render(<CommunityRules rules={[]} {...props} />);
    expect(screen.queryByTestId("community-rules")).toBeNull();
    rerender(
      <CommunityRules
        rules={[
          { title: "Be kind", description: "Always." },
          { title: "On topic", description: null },
        ]}
        {...props}
      />,
    );
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Be kindAlways.", "On topic"]);
  });
});

describe("community name feedback", () => {
  const type = (value: string) =>
    fireEvent.change(screen.getByTestId("community-name-input"), { target: { value } });
  const status = () => screen.getByTestId("community-name-status").textContent;

  it("names the Turkish letters at once and keeps the rule visible", () => {
    render(<CommunityCreateForm />);
    type("Kış_ağı");
    expect(screen.getByTestId("community-name-input")).toHaveValue("kış_ağı");
    expect(status()).toBe(
      clientT("communities.create_form.name_errors.non_ascii_characters", { chars: "ı, ş, ğ" }),
    );
    expect(screen.getByText(clientT("communities.create_form.name_hint"))).toBeInTheDocument();
    expect(screen.getByTestId("community-create-submit")).toBeDisabled();
  });

  it("does not silently turn İ into i", () => {
    render(<CommunityCreateForm />);
    type("İzmir");
    expect(status()).toBe(
      clientT("communities.create_form.name_errors.non_ascii_characters", { chars: "İ" }),
    );
  });

  it("reports every broken rule, spelling out spaces", () => {
    render(<CommunityCreateForm />);
    type("a ");
    expect(status()).toBe(clientT("communities.create_form.name_errors.too_short"));
    type("a b!");
    expect(status()).toBe(
      clientT("communities.create_form.name_errors.invalid_characters", {
        chars: `${clientT("communities.create_form.name_errors.space")}, !`,
      }),
    );
  });

  async function submit(response: Response) {
    global.fetch = vi.fn().mockResolvedValue(response);
    render(<CommunityCreateForm />);
    type("rustaceans");
    // The Markdown editor's textarea is the only one on the form.
    fireEvent.change(document.querySelector("textarea") as HTMLTextAreaElement, {
      target: { value: "About." },
    });
    fireEvent.click(screen.getByTestId("community-create-submit"));
  }

  it("shows the API's own name reason and clears it on edit", async () => {
    await submit(
      json(
        {
          code: "VALIDATION_FAILED",
          errors: [{ field: "name", reason: "reserved_name", invalidChars: [] }],
        },
        400,
      ),
    );
    const message = clientT("communities.create_form.name_errors.reserved_name");
    await waitFor(() => expect(status()).toBe(message));
    type("rustacean");
    expect(status()).toBe("");
  });

  it("says a taken name is taken", async () => {
    await submit(json({ code: "CONFLICT" }, 409));
    await waitFor(() =>
      expect(status()).toBe(clientT("communities.create_form.name_errors.already_taken")),
    );
  });

  it("explains the ownership limit", async () => {
    await submit(
      json(
        {
          code: "VALIDATION_FAILED",
          errors: [{ field: "owner", reason: "community_limit_reached" }],
        },
        400,
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("community-create-error")).toHaveTextContent(
        clientT("communities.create_form.error_limit"),
      ),
    );
  });
});

describe("rules editor", () => {
  const rules = [
    { title: "First", description: null },
    { title: "Second", description: "Why." },
  ];
  const click = (key: string, number: number) =>
    fireEvent.click(
      screen.getByRole("button", { name: clientT(`communities.mod.settings.${key}`, { number }) }),
    );
  const titles = () =>
    screen
      .queryAllByTestId("rule-item")
      .map((item) => (item.querySelector("input") as HTMLInputElement).value);

  it("reorders, removes and saves the whole list", async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ ok: true }));
    render(<RulesEditor communityName="rust" initialRules={rules} />);
    expect(screen.getByTestId("save-rules-button")).toBeDisabled();

    click("rule_move_down", 1);
    expect(titles()).toEqual(["Second", "First"]);
    click("rule_remove", 2);
    fireEvent.click(screen.getByTestId("save-rules-button"));

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/communities/rust",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ rules: [{ title: "Second", description: "Why." }] }),
        }),
      ),
    );
    await waitFor(() => expect(screen.getByTestId("save-rules-button")).toBeDisabled());
  });

  it("clears the list with an empty array", async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ ok: true }));
    render(<RulesEditor communityName="rust" initialRules={[{ title: "A", description: null }]} />);
    click("rule_remove", 1);
    fireEvent.click(screen.getByTestId("save-rules-button"));
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/communities/rust",
        expect.objectContaining({ body: JSON.stringify({ rules: [] }) }),
      ),
    );
  });

  it("stops at ten rules", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ title: `R${i}`, description: null }));
    render(<RulesEditor communityName="rust" initialRules={ten} />);
    expect(screen.getByTestId("add-rule-button")).toBeDisabled();
  });

  it("refuses a missing or oversized title without a request", () => {
    global.fetch = vi.fn();
    render(<RulesEditor communityName="rust" initialRules={[]} />);
    fireEvent.click(screen.getByTestId("add-rule-button"));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByTestId("save-rules-button"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      clientT("communities.mod.settings.rule_errors.title_required"),
    );

    const input = screen.getByTestId("rule-item").querySelector("input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "x".repeat(101) } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      clientT("communities.mod.settings.rule_errors.title_too_long"),
    );
    fireEvent.change(screen.getByTestId("rule-item").querySelector("textarea") as Element, {
      target: { value: "y".repeat(501) },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      clientT("communities.mod.settings.rule_errors.description_too_long"),
    );
    fireEvent.click(screen.getByTestId("save-rules-button"));
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("keeps the edits when the save fails", async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ code: "FORBIDDEN" }, 403));
    render(<RulesEditor communityName="rust" initialRules={rules} />);
    click("rule_move_up", 2);
    fireEvent.click(screen.getByTestId("save-rules-button"));
    await waitFor(() => expect(screen.getByTestId("save-rules-button")).toBeEnabled());
    expect(titles()).toEqual(["Second", "First"]);
  });
});

describe("community image settings and cropping", () => {
  const drawImage = vi.fn();

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(new Blob(["x"], { type: "image/webp" })),
    );
  });

  function pick(kind: "icon" | "banner", width: number, height: number, type = "image/png") {
    fireEvent.change(screen.getByTestId(`image-input-${kind}`), {
      target: { files: [new File(["x"], "photo.png", { type })] },
    });
    const source = screen.queryByTestId("image-crop-source");
    if (!source) return;
    Object.defineProperty(source, "naturalWidth", { value: width });
    Object.defineProperty(source, "naturalHeight", { value: height });
    fireEvent.load(source);
  }

  /** The source rectangle of the last draw: x, y, width, height, then the output size. */
  const drawn = () => {
    const [, x, y, w, h, , , outW, outH] = drawImage.mock.calls.at(-1) as number[];
    return [x, y, w, h, outW, outH].map((value) => Math.round(value as number));
  };

  const settings = () =>
    render(
      <ImagesSettings communityName="rust" iconUrl="/communities/rust/icon?v=a" bannerUrl={null} />,
    );

  it("crops the middle square and uploads it", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(json({ ok: true, url: "/communities/rust/icon?v=new" }, 201));
    settings();
    pick("icon", 2000, 1000);
    fireEvent.click(screen.getByTestId("image-crop-confirm"));

    await waitFor(() => expect(screen.queryByTestId("image-crop-dialog")).toBeNull());
    expect(drawn()).toEqual([500, 0, 1000, 1000, 512, 512]);
    const [url, init] = vi.mocked(global.fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/communities/rust/icon");
    expect((init.body as FormData).get("file")).toBeInstanceOf(Blob);
    expect(imagePath("community-icon", screen.getByTestId("image-field-icon"))).toBe(
      "/api/communities/rust/icon?v=new",
    );
  });

  it("frames a banner 3:1 and pans and zooms from the keyboard", async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ code: "UNSUPPORTED_MEDIA" }, 415));
    settings();
    pick("banner", 900, 900);
    const frame = screen.getByTestId("image-crop-frame");
    fireEvent.keyDown(frame, { key: "ArrowUp", shiftKey: true });
    fireEvent.click(screen.getByTestId("image-crop-confirm"));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    // 900x300 frame moved up by 10% of its height, never upscaled.
    expect(drawn()).toEqual([0, 270, 900, 300, 900, 300]);

    fireEvent.change(screen.getByTestId("image-crop-zoom"), { target: { value: "2" } });
    for (let i = 0; i < 20; i++) fireEvent.keyDown(frame, { key: "ArrowLeft", shiftKey: true });
    await waitFor(() => expect(screen.getByTestId("image-crop-confirm")).toBeEnabled());
    fireEvent.click(screen.getByTestId("image-crop-confirm"));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    // Zoomed to 450x150 and clamped at the left edge.
    expect(drawn()).toEqual([0, 345, 450, 150, 450, 150]);
    // A failed upload leaves the cropper open to retry.
    expect(screen.getByTestId("image-crop-dialog")).toBeInTheDocument();
  });

  it("rejects a file that is not an accepted image", () => {
    settings();
    pick("icon", 10, 10, "image/svg+xml");
    expect(screen.queryByTestId("image-crop-dialog")).toBeNull();
  });

  it("says when the picked image cannot be read", () => {
    settings();
    fireEvent.change(screen.getByTestId("image-input-icon"), {
      target: { files: [new File(["x"], "broken.png", { type: "image/png" })] },
    });
    fireEvent.error(screen.getByTestId("image-crop-source"));
    expect(screen.getByTestId("image-crop-error")).toBeInTheDocument();
    expect(screen.getByTestId("image-crop-confirm")).toBeDisabled();
  });

  it("removes an image", async () => {
    global.fetch = vi.fn().mockResolvedValue(json({ ok: true }));
    settings();
    fireEvent.click(screen.getByTestId("image-remove-icon"));
    await waitFor(() => expect(screen.queryByTestId("image-remove-icon")).toBeNull());
    expect(global.fetch).toHaveBeenCalledWith("/api/communities/rust/icon", { method: "DELETE" });
  });
});

describe("translations", () => {
  it("has the same new keys in Turkish and English", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const en = getDictionary("en");
    const tr = getDictionary("tr");
    expect(keys(tr.imageCrop)).toEqual(keys(en.imageCrop));
    expect(keys(tr.communities).sort()).toEqual(keys(en.communities).sort());
    expect(t("communities.online_count", { count: 3 })).toBe("3 online");
  });
});
