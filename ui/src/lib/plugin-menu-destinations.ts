import { Puzzle, type LucideIcon } from "lucide-react";
import type { PluginUiContribution } from "@/api/plugins";

export type PluginMenuDestination = { label: string; to: string; icon: LucideIcon };

/**
 * irris: the coordinator layout's "More" list is a fixed set of destinations and never drew a plugin's sidebar entry
 * (the classic sidebar does, through PluginSlotOutlet). A plugin that declares BOTH a page with a route and a sidebar
 * entry has asked to be in the menu: give it a row that opens its page (and, like every row, can be pinned — the pin is
 * keyed by the route). The label is the sidebar entry's display name. A plugin with only one of the two adds nothing.
 */
export function pluginMenuDestinations(
  contributions: readonly PluginUiContribution[] | undefined,
): PluginMenuDestination[] {
  const out: PluginMenuDestination[] = [];
  const seen = new Set<string>();
  for (const contribution of contributions ?? []) {
    const sidebar = contribution.slots.find((slot) => slot.type === "sidebar");
    const page = contribution.slots.find((slot) => slot.type === "page" && Boolean(slot.routePath));
    if (!sidebar || !page?.routePath) continue;
    const to = `/${page.routePath.replace(/^\/+/, "")}`;
    if (seen.has(to)) continue;
    seen.add(to);
    out.push({ label: sidebar.displayName || page.displayName || contribution.displayName, to, icon: Puzzle });
  }
  return out;
}
