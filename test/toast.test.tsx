// @vitest-environment happy-dom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster, toast } from "@/components/ui/toast";

describe("toast deduplication", () => {
  afterEach(() => {
    toast.dismiss();
    vi.useRealTimers();
    cleanup();
  });

  it("keeps a single toast when the same type and message fire repeatedly", async () => {
    render(<Toaster duration={4000} />);

    act(() => {
      toast.error("Vote failed");
      toast.error("Vote failed");
      toast.error("Vote failed");
    });

    await waitFor(() => {
      const items = document.querySelectorAll("[data-sonner-toast]");
      expect(items).toHaveLength(1);
      expect(items[0].textContent).toContain("Vote failed");
    });
  });

  it("shows different messages or types together", async () => {
    render(<Toaster duration={4000} />);

    act(() => {
      toast.error("Vote failed");
      toast.error("Save failed");
      toast.success("Vote failed");
    });

    await waitFor(() => {
      const items = document.querySelectorAll("[data-sonner-toast]");
      expect(items).toHaveLength(3);
    });
  });

  it("restarts the timer when an identical toast is triggered again", async () => {
    const spy = vi.spyOn(await import("sonner").then((m) => m.toast), "error");
    render(<Toaster duration={4000} />);

    act(() => {
      toast.error("Rate limited");
    });
    const firstCall = spy.mock.calls[0];
    expect(firstCall?.[0]).toBe("Rate limited");
    const firstId = firstCall?.[1]?.id;
    expect(firstId).toBeTruthy();

    act(() => {
      toast.error("Rate limited");
    });
    const secondCall = spy.mock.calls[1];
    expect(secondCall?.[1]?.id).toBe(firstId);
    expect(secondCall?.[1]?.duration).not.toBe(firstCall?.[1]?.duration);

    spy.mockRestore();
  });
});
