import { Puzzle, type LucideIcon } from "lucide-react";
import type { PluginUiContribution } from "@/api/plugins";
import { normalizeCompanyPrefix } from "@/lib/company-routes";

export type PluginMenuDestination = { label: string; to: string; icon: LucideIcon };

/**
 * irris: the coordinator layout's "More" list is a fixed set of destinations and never drew a plugin's sidebar entry
 * (the classic sidebar does, through PluginSlotOutlet). A plugin that declares BOTH a page with a route and a sidebar
 * entry has asked to be in the menu: give it a row that opens its page (and, like every row, can be pinned — the pin is
 * keyed by the route). The label is the sidebar entry's display name. A plugin with only one of the two adds nothing.
 *
 * The address is the full company path (`/IRS/features`): the router's `Link` adds the company prefix only to a path whose
 * first segment is a built-in board route, and takes any other first segment for a company prefix, so a bare `/features`
 * opened "Organization not found: no organization matches prefix FEATURES" (found on the board's phone, 2026-12-13).
 * Without a company prefix there is no valid address, so nothing is listed.
 */
export function pluginMenuDestinations(
  contributions: readonly PluginUiContribution[] | undefined,
  companyPrefix: string | null | undefined,
): PluginMenuDestination[] {
  const prefix = companyPrefix ? normalizeCompanyPrefix(companyPrefix) : "";
  if (!prefix) return [];
  const out: PluginMenuDestination[] = [];
  const seen = new Set<string>();
  for (const contribution of contributions ?? []) {
    const sidebar = contribution.slots.find((slot) => slot.type === "sidebar");
    const page = contribution.slots.find((slot) => slot.type === "page" && Boolean(slot.routePath));
    if (!sidebar || !page?.routePath) continue;
    const to = `/${prefix}/${page.routePath.replace(/^\/+/, "")}`;
    if (seen.has(to)) continue;
    seen.add(to);
    out.push({ label: sidebar.displayName || page.displayName || contribution.displayName, to, icon: Puzzle });
  }
  return out;
}
