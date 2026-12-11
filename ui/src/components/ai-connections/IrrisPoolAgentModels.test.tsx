// @vitest-environment jsdom
// irris: a pooled agent picks its model and effort per provider in the pool (IRRISketch todo 2026-12-11_11/01).

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AiConnectionPool } from "@paperclipai/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapterModels = vi.fn();
vi.mock("@/api/agents", () => ({ agentsApi: { adapterModels: (...args: unknown[]) => adapterModels(...args) } }));

import { IrrisPoolAgentModels } from "./IrrisPoolAgentModels";

const id = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`;
const subscription = { mode: "shared", provider: "anthropic", method: "subscription", connectionId: id(1), grantId: id(2) } as const;
const apiKey = { mode: "shared", provider: "anthropic", method: "api_key", connectionId: id(3), grantId: id(4) } as const;
const openRouter = { mode: "shared", provider: "openrouter", method: "api_key", connectionId: id(5), grantId: id(6) } as const;
const pool = {
  id: id(7), companyId: "company-1", pluginKey: "irris.pool-router", revision: 1, name: "Mine", enabled: true, mode: "usage_aware", thresholdPercent: 90,
  members: [
    { id: id(8), binding: subscription, profile: { provider: "acpx", acpxAgent: "claude", model: "claude-opus-5-5" } },
    { id: id(9), binding: apiKey, profile: { provider: "acpx", acpxAgent: "claude", model: "claude-opus-5-5" } },
    { id: id(1).replace(/1/g, "a"), binding: openRouter, profile: { provider: "opencode", model: "openrouter/anthropic/claude-sonnet-4.6" } },
  ],
} as unknown as AiConnectionPool;

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

describe("IrrisPoolAgentModels", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    adapterModels.mockReset();
    adapterModels.mockImplementation(async (_company: string, _type: string, options: { provider: string }) => options.provider === "acpx"
      ? [{ id: "claude-opus-5-5", label: "Claude Opus 5.5" }, { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" }]
      : [{ id: "openrouter/anthropic/claude-sonnet-4.6", label: "Sonnet via OpenRouter" }]);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  const show = async (value?: Record<string, { model?: string; effort?: string }>, onChange = vi.fn()) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(<QueryClientProvider client={client}>
      <IrrisPoolAgentModels companyId="company-1" pool={pool} ownProvider="anthropic" ownModel="claude-sonnet-5-5" value={value} onChange={onChange} />
    </QueryClientProvider>));
    await flush();
    await flush();
    return onChange;
  };
  const select = (label: string) => container.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement | null;
  const choose = (element: HTMLSelectElement, value: string) => act(() => {
    element.value = value;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });

  it("shows one row per provider, the agent's own model first for its provider, the fallback for the others", async () => {
    await show();
    const claude = select("Claude model for this agent")!;
    expect(claude.options[0].textContent).toBe("Same as the agent (claude-sonnet-5-5)");
    expect([...claude.options].map(option => option.value)).toEqual(["", "claude-opus-5-5", "claude-sonnet-5-5"]);
    const other = [...container.querySelectorAll("select")].find(element => element.getAttribute("aria-label")?.endsWith("model for this agent") && element !== claude)!;
    expect(other.options[0].textContent).toBe("The account's fallback (openrouter/anthropic/claude-sonnet-4.6)");
    // The Claude list is read through the API-key account, the live one.
    expect(adapterModels).toHaveBeenCalledWith("company-1", "paperclip_runner", expect.objectContaining({ provider: "acpx", acpxAgent: "claude", aiConnection: apiKey }));
    // Efforts for Claude; none known for OpenRouter.
    expect(select("Claude effort for this agent")).not.toBeNull();
    expect(container.querySelectorAll('select[aria-label$="effort for this agent"]').length).toBe(1);
  });

  it("saves a choice per provider and removes it when set back to the first option", async () => {
    const onChange = await show({ openrouter: { model: "openrouter/anthropic/claude-sonnet-4.6" } });
    choose(select("Claude model for this agent")!, "claude-opus-5-5");
    expect(onChange).toHaveBeenLastCalledWith({ openrouter: { model: "openrouter/anthropic/claude-sonnet-4.6" }, anthropic: { model: "claude-opus-5-5" } });
    act(() => root.unmount());
    root = createRoot(container);
    const again = await show({ anthropic: { model: "claude-opus-5-5", effort: "high" } });
    expect(select("Claude effort for this agent")!.value).toBe("high");
    choose(select("Claude model for this agent")!, "");
    expect(again).toHaveBeenLastCalledWith({});
  });
});
