import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const sessionKey = "openravel.session";

function signIn({
  name = "Alex Conductor",
  workspaceKey = "dev-key",
  remember = true,
}: {
  name?: string;
  workspaceKey?: string;
  remember?: boolean;
} = {}) {
  fireEvent.change(screen.getByLabelText(/name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/workspace key/i), {
    target: { value: workspaceKey },
  });
  if (!remember) {
    fireEvent.click(screen.getByLabelText(/remember me/i));
  }
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

function buttonWithText(text: string): HTMLButtonElement {
  const button = screen.getAllByText(text)[0]?.closest("button");
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`No button found for ${text}`);
  }
  return button;
}

describe("OpenRavel dashboard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("protects the dashboard until a local session signs in", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: /sign in to open/i })).toBeInTheDocument();

    signIn();

    expect(screen.getByText("Worker Lanes")).toBeInTheDocument();
    expect(screen.getByText("Build Auth and Dashboard")).toBeInTheDocument();
  });

  it("requires an explicit workspace key before signing in", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByRole("heading", { name: /sign in to open/i })).toBeInTheDocument();
    expect(screen.getByText(/enter the workspace key/i)).toBeInTheDocument();
    expect(screen.queryByText("Worker Lanes")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(sessionKey)).toBeNull();
  });

  it("does not persist the workspace key when remember me is enabled", async () => {
    render(<App />);

    const workspaceKey = "secret-workspace-key";
    signIn({ workspaceKey });

    const rawSession = window.localStorage.getItem(sessionKey);
    expect(rawSession).not.toBeNull();
    expect(rawSession).not.toContain(workspaceKey);
    const storedSession = JSON.parse(rawSession ?? "{}");
    expect(storedSession).toMatchObject({ remember: true });
    expect(storedSession).not.toHaveProperty("workspaceKey");
  });

  it("does not persist a session when remember me is disabled", async () => {
    render(<App />);

    signIn({ workspaceKey: "throwaway-key", remember: false });

    expect(screen.getByText("Worker Lanes")).toBeInTheDocument();
    expect(window.localStorage.getItem(sessionKey)).toBeNull();
  });

  it("clears corrupted saved sessions and stays signed out", async () => {
    window.localStorage.setItem(sessionKey, "{bad json");

    render(<App />);

    expect(window.localStorage.getItem(sessionKey)).toBeNull();
    expect(screen.getByRole("heading", { name: /sign in to open/i })).toBeInTheDocument();
  });

  it("does not repopulate a workspace key from a saved session", async () => {
    const signedInAt = new Date();
    window.localStorage.setItem(
      sessionKey,
      JSON.stringify({
        name: "Alex Conductor",
        workspaceKey: "saved-secret-key",
        remember: true,
        signedInAt: signedInAt.toISOString(),
        expiresAt: new Date(signedInAt.getTime() + 60 * 60 * 1000).toISOString(),
      }),
    );

    render(<App />);

    expect(screen.getByLabelText(/workspace key/i)).toHaveValue("");
  });

  it("spawns a worker lane from the dashboard action", async () => {
    render(<App />);

    signIn();
    fireEvent.click(buttonWithText("Spawn Worker"));

    expect(screen.getByText("worker-6")).toBeInTheDocument();
    expect(screen.getByText(/spawned worker-6/i)).toBeInTheDocument();
  });

  it("copies the attach command and records the dashboard event", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<App />);

    signIn();
    fireEvent.click(buttonWithText("Copy Attach Command"));

    expect(writeText).toHaveBeenCalledWith("tmux attach -t openravel-1780948608");
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(screen.getByText(/copied attach command/i)).toBeInTheDocument();
  });

  it("marks the selected task done", async () => {
    render(<App />);

    signIn();
    fireEvent.click(buttonWithText("Mark Task Done"));

    const selectedTask = screen.getByText("Implement worker dashboard").closest("button");
    if (!selectedTask) {
      throw new Error("Selected task button was not rendered");
    }
    expect(within(selectedTask).getByText("done")).toBeInTheDocument();
  });
});
