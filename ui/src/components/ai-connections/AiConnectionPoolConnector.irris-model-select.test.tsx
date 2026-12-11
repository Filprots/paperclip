// @vitest-environment jsdom
// irris: the pool form's model is chosen from the models route's list, not typed (todo 2026-12-11_11/01).

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AiConnectionPoolMember } from "@paperclipai/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapterModels = vi.fn();
vi.mock("@/api/agents", () => ({ agentsApi: { adapterModels: (...args: unknown[]) => adapterModels(...args) } }));

import { PoolMemberModelSelect } from "./AiConnectionPoolConnector";

const member = (model: string): AiConnectionPoolMember => ({
  id: "m1",
  binding: { mode: "shared", provider: "anthropic", method: "api_key", connectionId: "11111111-1111-4111-8111-111111111111", grantId: "22222222-2222-4222-8222-222222222222" },
  profile: { provider: "acpx", acpxAgent: "claude", model },
} as AiConnectionPoolMember);

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

describe("PoolMemberModelSelect", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    adapterModels.mockReset();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  const show = async (model: string, onChange = vi.fn()) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(<QueryClientProvider client={client}><PoolMemberModelSelect companyId="company-1" member={member(model)} index={0} onChange={onChange} /></QueryClientProvider>));
    await flush();
    await flush();
    return onChange;
  };

  it("offers the account's models as a list and asks the route for this account", async () => {
    adapterModels.mockResolvedValue([{ id: "claude-opus-5-5", label: "Claude Opus 5.5" }, { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" }]);
    const onChange = await show("claude-opus-5-5");
    expect(adapterModels).toHaveBeenCalledWith("company-1", "paperclip_runner", expect.objectContaining({ provider: "acpx", acpxAgent: "claude", aiConnection: member("x").binding }));
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(container.querySelector("input")).toBeNull();
    expect([...select.options].map(option => option.value)).toEqual(["claude-opus-5-5", "claude-haiku-5-5"]);
    expect(select.value).toBe("claude-opus-5-5");
    act(() => {
      select.value = "claude-haiku-5-5";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith("claude-haiku-5-5");
  });

  it("keeps a model the account does not offer, marked, so a saved typo shows", async () => {
    adapterModels.mockResolvedValue([{ id: "claude-opus-5-5", label: "Claude Opus 5.5" }]);
    await show("claude-opuss-5-5");
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("claude-opuss-5-5");
    expect(select.options[0].textContent).toContain("not offered by this account");
  });

  it("falls back to the text field when the list cannot be read", async () => {
    adapterModels.mockRejectedValue(new Error("unavailable"));
    await show("claude-opus-5-5");
    expect(container.querySelector("select")).toBeNull();
    expect((container.querySelector("input") as HTMLInputElement).value).toBe("claude-opus-5-5");
  });
});
