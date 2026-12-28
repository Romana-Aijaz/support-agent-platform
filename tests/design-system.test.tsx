// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignPage from "@/app/design/page";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ALL_STATUSES, StatusChip, type Status } from "@/components/ui/status-chip";
import { ToastProvider, useToast, type ToastTone } from "@/components/ui/toast";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("status chip", () => {
  const labels: Record<Status, string> = {
    waiting: "Waiting",
    approved: "Approved",
    denied: "Denied",
    blocked: "Blocked",
    healthy: "Healthy",
    stopped: "Stopped",
    cancelled: "Cancelled",
    timed_out: "Timed out",
    draft: "Draft",
    escalated: "Escalated",
    review_needed: "Review needed",
    queued: "Queued",
    running: "Running",
    waiting_approval: "Waiting for approval",
    completed: "Completed",
    failed: "Failed",
  };

  it("has a label for every status", () => {
    expect([...ALL_STATUSES].sort()).toEqual(Object.keys(labels).sort());
  });

  it.each(Object.entries(labels))("%s shows %s", (status, label) => {
    const { container } = render(<StatusChip status={status as Status} />);
    expect(container.textContent).toBe(label);
  });
});

describe("confirm dialog", () => {
  function Example({ onConfirm }: { onConfirm: () => unknown }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <ConfirmDialog open={open} onOpenChange={setOpen} destructive title="Stop agent for Acme Goods?" description="Halts active runs." confirmLabel="Stop agent" onConfirm={onConfirm} />
      </>
    );
  }
  const button = (name: string) => screen.getByRole("button", { name });

  async function openDialog(onConfirm: () => unknown = () => undefined) {
    const user = userEvent.setup();
    render(<Example onConfirm={onConfirm} />);
    await user.click(button("Open"));
    expect(screen.getByRole("alertdialog", { name: "Stop agent for Acme Goods?" })).toBeDefined();
    return user;
  }

  it("starts on Cancel and keeps focus inside, in both directions", async () => {
    const user = await openDialog();
    expect(document.activeElement).toBe(button("Cancel"));
    await user.tab();
    expect(document.activeElement).toBe(button("Stop agent"));
    await user.tab();
    expect(document.activeElement).toBe(button("Cancel"));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(button("Stop agent"));
  });

  it("cancels on Escape and returns focus to the button that opened it", async () => {
    const onConfirm = vi.fn();
    const user = await openDialog(onConfirm);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(button("Open")));
  });

  it("confirms once, and cannot be closed while it waits", async () => {
    let finish = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const user = await openDialog(onConfirm);
    await user.dblClick(button("Stop agent"));
    await user.keyboard("{Escape}");
    await user.click(button("Cancel"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alertdialog")).toBeDefined();
    await act(async () => finish());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("stays open and says so when the action fails", async () => {
    const user = await openDialog(() => Promise.reject(new Error("no")));
    await user.click(button("Stop agent"));
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("toast", () => {
  function Fire({ tone }: { tone: ToastTone }) {
    const toast = useToast();
    return <button onClick={() => toast(tone, "Refund logged.")}>Fire</button>;
  }
  const show = (tone: ToastTone) =>
    render(
      <ToastProvider>
        <Fire tone={tone} />
      </ToastProvider>,
    );
  const dismiss = () => screen.queryByRole("button", { name: "Dismiss" });

  it.each([
    ["success", "polite", "Success: Refund logged."],
    ["warning", "polite", "Warning: Refund logged."],
    ["danger", "assertive", "Alert: Refund logged."],
  ] as const)("announces a %s toast as %s", async (tone, live, text) => {
    const user = userEvent.setup();
    show(tone);
    await user.click(screen.getByRole("button", { name: "Fire" }));
    await waitFor(() => {
      const spoken = [...document.querySelectorAll(`[aria-live="${live}"]`)].map((el) => el.textContent?.replace(/\s+/g, " "));
      expect(spoken.join("|")).toContain(text);
    });
  });

  it("closes with its button", async () => {
    const user = userEvent.setup();
    show("danger");
    await user.click(screen.getByRole("button", { name: "Fire" }));
    await user.click(dismiss()!);
    expect(dismiss()).toBeNull();
  });

  it.each([
    ["success", 6_000],
    ["warning", 10_000],
    ["danger", 10_000],
  ] as const)("closes a %s toast by itself after %i ms", (tone, duration) => {
    vi.useFakeTimers();
    show(tone);
    fireEvent.click(screen.getByRole("button", { name: "Fire" }));
    act(() => void vi.advanceTimersByTime(duration - 100));
    expect(dismiss()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(200));
    expect(dismiss()).toBeNull();
  });
});

describe("/design route", () => {
  it("is not found in a real production build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "off");
    await expect(DesignPage()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });

  it("opens in development and in a mock-API build", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "off");
    await expect(DesignPage()).resolves.toBeDefined();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_API_MOCKING", "on");
    await expect(DesignPage()).resolves.toBeDefined();
  });
});
