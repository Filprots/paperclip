import { useQuery } from "@tanstack/react-query";
import type { AiConnectionPool, AiConnectionPoolMember } from "@paperclipai/shared";
import { agentsApi } from "@/api/agents";
import { setupEfforts } from "@/lib/agent-setup-fields";
import { AI_PROVIDERS } from "./model";

/**
 * irris: the agent picks the model, the pool picks the account (the board, 2026-12-11; IRRISketch todo 2026-12-11_11/01).
 * For a pooled agent, one model and one effort per provider in the pool, saved as
 * `runtimeConfig.irrisPoolModels[provider] = { model?, effort? }`. Empty means: the agent's own model and effort where
 * the account can run them, otherwise the account's fallback model from the pool form. The server applies the same
 * order (ai-connection-router `irrisPoolMemberOverrides`); a task's own override still wins.
 */
export type IrrisPoolModels = Record<string, { model?: string; effort?: string }>;

const harnessForProvider = (provider: string) =>
  provider === "anthropic" ? "claude_local" : provider === "openai" ? "codex_local" : provider === "xai" ? "grok_local" : "";

export function irrisPoolProviders(pool: AiConnectionPool) {
  const byProvider = new Map<string, AiConnectionPoolMember[]>();
  for (const member of pool.members) byProvider.set(member.binding.provider, [...(byProvider.get(member.binding.provider) ?? []), member]);
  return [...byProvider.entries()].map(([provider, members]) => ({
    provider,
    members,
    // The list is read through one account of the provider: an API key's live list where there is one.
    representative: members.find(member => member.binding.method === "api_key") ?? members[0],
  }));
}

export function IrrisPoolAgentModels({ companyId, pool, ownProvider, ownModel, value, onChange, readOnly = false }: {
  companyId: string;
  pool: AiConnectionPool;
  ownProvider?: string;
  ownModel?: string;
  value?: IrrisPoolModels;
  onChange: (next: IrrisPoolModels) => void;
  readOnly?: boolean;
}) {
  const choices = value ?? {};
  const change = (provider: string, patch: { model?: string; effort?: string }) => {
    const merged = { ...choices[provider], ...patch };
    const entry = Object.fromEntries(Object.entries(merged).filter(([, v]) => typeof v === "string" && v.trim()));
    const next = { ...choices };
    if (Object.keys(entry).length) next[provider] = entry; else delete next[provider];
    onChange(next);
  };
  return (
    <fieldset className="space-y-3 rounded-md border px-3 py-3 text-sm" aria-label="Model per provider in this pool">
      <legend className="px-1 text-xs font-medium text-muted-foreground">Model per provider in this pool</legend>
      <p className="text-xs text-muted-foreground">
        The pool chooses the account; this agent chooses the model. Leave a provider on its first option to use the agent's
        own model where the account can run it, otherwise the account's fallback model.
      </p>
      {irrisPoolProviders(pool).map(group => (
        <IrrisProviderRow key={group.provider} companyId={companyId} group={group} ownProvider={ownProvider} ownModel={ownModel}
          choice={choices[group.provider]} readOnly={readOnly} onChange={patch => change(group.provider, patch)} />
      ))}
    </fieldset>
  );
}

function IrrisProviderRow({ companyId, group, ownProvider, ownModel, choice, readOnly, onChange }: {
  companyId: string;
  group: ReturnType<typeof irrisPoolProviders>[number];
  ownProvider?: string;
  ownModel?: string;
  choice?: { model?: string; effort?: string };
  readOnly: boolean;
  onChange: (patch: { model?: string; effort?: string }) => void;
}) {
  const rep = group.representative;
  const models = useQuery({
    queryKey: ["pool-member-models", companyId, rep.binding.connectionId, rep.binding.grantId, rep.profile.provider, rep.profile.acpxAgent ?? ""],
    queryFn: () => agentsApi.adapterModels(companyId, "paperclip_runner", { provider: rep.profile.provider, acpxAgent: rep.profile.acpxAgent, aiConnection: rep.binding }),
    staleTime: 5 * 60_000,
  });
  const name = AI_PROVIDERS[group.provider as keyof typeof AI_PROVIDERS]?.name ?? group.provider;
  const fallbacks = [...new Set(group.members.map(member => member.profile.model))].join(", ");
  const usesOwn = group.provider === ownProvider && Boolean(ownModel);
  const defaultLabel = usesOwn ? `Same as the agent (${ownModel})` : `The account's fallback (${fallbacks})`;
  const chosen = choice?.model ?? "";
  const list = models.data ?? [];
  const listed = !chosen || list.some(model => model.id === chosen);
  const effectiveModel = chosen || (usesOwn ? ownModel! : group.members[0].profile.model);
  const efforts = setupEfforts(harnessForProvider(group.provider), effectiveModel);
  const select = "block w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground";
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="space-y-1 text-xs text-muted-foreground">
        {name} model · {group.members.length} {group.members.length === 1 ? "account" : "accounts"}
        <select aria-label={`${name} model for this agent`} className={select} disabled={readOnly} value={chosen}
          onChange={event => onChange({ model: event.target.value, effort: undefined })}>
          <option value="">{defaultLabel}</option>
          {!listed && <option value={chosen}>{chosen} (not offered by this account)</option>}
          {list.map(model => <option key={model.id} value={model.id}>{model.label && model.label !== model.id ? `${model.label} (${model.id})` : model.id}</option>)}
        </select>
      </label>
      {efforts.length > 0 && (
        <label className="space-y-1 text-xs text-muted-foreground">
          {name} effort
          <select aria-label={`${name} effort for this agent`} className={select} disabled={readOnly} value={choice?.effort ?? ""}
            onChange={event => onChange({ effort: event.target.value })}>
            <option value="">{usesOwn && !chosen ? "Same as the agent" : "The model's default"}</option>
            {efforts.map(effort => <option key={effort} value={effort}>{effort}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
