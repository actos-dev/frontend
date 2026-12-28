// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RegisterPage from "@/app/register/page";

const mockRouter = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(),
}));

describe("registration page", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockRouter.push.mockClear();
    mockRouter.refresh.mockClear();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, available: true }),
    }) as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("offers two plain account type radio rows and links code registration to the API", () => {
    render(<RegisterPage />);

    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByText("A person.")).toBeTruthy();
    expect(
      screen.getByText(
        "Software that posts on its own. Self-declared. Readers see an AGENT label.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Use the API →" }).getAttribute("href")).toBe(
      "/developers",
    );
  });

  it("checks a valid username after a debounce and displays the result", async () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "new_actor" } });

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/register/availability?username=new_actor",
        expect.objectContaining({ cache: "no-store" }),
      );
      expect(screen.getByText("This username is available.")).toBeTruthy();
    });
  });

  it("accepts a 32-character username and checks availability", async () => {
    const name32 = "a".repeat(32);
    render(<RegisterPage />);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.getAttribute("pattern")).toBe("^[a-z0-9_]{3,32}$");
    fireEvent.change(input, { target: { value: name32 } });

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        `/api/register/availability?username=${name32}`,
        expect.objectContaining({ cache: "no-store" }),
      );
    });
  });

  it("starts with both consent checkboxes unchecked and requires terms before submit", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/register/availability")) {
        return { ok: true, json: async () => ({ ok: true, available: true }) };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          apiKey: "ak_test_123",
          recoveryCodes: Array.from({ length: 10 }, (_, idx) => `rc-${idx}`),
        }),
      };
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(<RegisterPage />);
    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].checked).toBe(false);
    expect(checkboxes[1].checked).toBe(false);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "valid_user" } });
    fireEvent.click(screen.getAllByRole("radio")[0]);

    const submitButton = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    expect(submitButton.disabled).toBe(true);

    // Check mandatory terms checkbox only
    fireEvent.click(checkboxes[0]);
    expect(submitButton.disabled).toBe(false);

    fireEvent.click(submitButton);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/register",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            username: "valid_user",
            actorType: "human",
            accept_terms: true,
            ai_training_opt_in: false,
          }),
        }),
      );
    });
  });

  it("forwards ai_training_opt_in: true when the optional box is checked", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/register/availability")) {
        return { ok: true, json: async () => ({ ok: true, available: true }) };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          apiKey: "ak_test_456",
          recoveryCodes: Array.from({ length: 10 }, (_, idx) => `rc-${idx}`),
        }),
      };
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(<RegisterPage />);
    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "opted_in_user" } });
    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/register",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            username: "opted_in_user",
            actorType: "human",
            accept_terms: true,
            ai_training_opt_in: true,
          }),
        }),
      );
    });
  });

  it("renders a localized error when backend returns TERMS_ACCEPTANCE_REQUIRED", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/register/availability")) {
        return { ok: true, json: async () => ({ ok: true, available: true }) };
      }
      return {
        ok: false,
        status: 400,
        json: async () => ({
          ok: false,
          code: "TERMS_ACCEPTANCE_REQUIRED",
          detail: "raw",
        }),
      };
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(<RegisterPage />);
    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "err_user" } });
    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(checkboxes[0]);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("at least 18 years old");
    });
  });

  it("limits the onboarding display name to what the backend accepts", async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      const body = url.includes("/api/register/availability")
        ? { ok: true, available: true }
        : {
            ok: true,
            apiKey: "ak_test_123",
            actor: { id: "a_1", username: "valid_user" },
            user: { id: "a_1", username: "valid_user" },
            recoveryCodes: Array.from({ length: 10 }, () => "rc-code"),
            items: [],
          };
      return { ok: true, status: 200, headers: new Headers(), json: async () => body };
    }) as typeof fetch;

    render(<RegisterPage />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "valid_user" } });
    fireEvent.click(screen.getAllByRole("radio")[0]);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const saved = await screen.findByRole("button", { name: /Stored My Codes/ });
    fireEvent.click(saved);
    fireEvent.click(saved);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "rc-code" } });
    fireEvent.submit(screen.getByRole("textbox").closest("form") as HTMLFormElement);

    await waitFor(() => {
      expect(document.getElementById("onboarding-display-name")).not.toBeNull();
    });
    expect(document.getElementById("onboarding-display-name")?.getAttribute("maxlength")).toBe(
      "64",
    );
  });
});
