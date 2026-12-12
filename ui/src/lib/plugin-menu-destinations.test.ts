import { describe, expect, it } from "vitest";
import type { PluginUiContribution } from "@/api/plugins";
import { pluginMenuDestinations } from "./plugin-menu-destinations";

const slot = (type: string, extra: Record<string, unknown> = {}) =>
  ({ type, id: `${type}-1`, displayName: type, exportName: "X", ...extra }) as PluginUiContribution["slots"][number];
const contribution = (displayName: string, slots: PluginUiContribution["slots"]): PluginUiContribution =>
  ({ pluginId: displayName, pluginKey: `k.${displayName}`, displayName, version: "1", uiEntryFile: "index.js", slots, launchers: [] });

describe("pluginMenuDestinations", () => {
  it("gives a row to a plugin with both a routed page and a sidebar entry, labelled by the sidebar entry", () => {
    const rows = pluginMenuDestinations([
      contribution("Features plugin", [slot("page", { routePath: "features", displayName: "Features page" }), slot("sidebar", { displayName: "Features" })]),
    ]);
    expect(rows.map(({ label, to }) => ({ label, to }))).toEqual([{ label: "Features", to: "/features" }]);
  });

  it("adds nothing for a plugin with only a sidebar entry, only a page, or a page without a route", () => {
    expect(pluginMenuDestinations([
      contribution("a", [slot("sidebar")]),
      contribution("b", [slot("page", { routePath: "b" })]),
      contribution("c", [slot("page"), slot("sidebar")]),
      contribution("d", [slot("detailTab"), slot("sidebar")]),
    ])).toEqual([]);
  });

  it("keeps the order of the plugins, strips a leading slash, and lists a route once", () => {
    const rows = pluginMenuDestinations([
      contribution("one", [slot("page", { routePath: "/support-desk" }), slot("sidebar", { displayName: "Support desk" })]),
      contribution("two", [slot("page", { routePath: "support-desk" }), slot("sidebar", { displayName: "Duplicate" })]),
      contribution("three", [slot("page", { routePath: "features" }), slot("sidebar", { displayName: "Features" })]),
    ]);
    expect(rows.map(({ label, to }) => `${to}=${label}`)).toEqual(["/support-desk=Support desk", "/features=Features"]);
  });

  it("copes with no contributions yet (the query has not answered)", () => {
    expect(pluginMenuDestinations(undefined)).toEqual([]);
    expect(pluginMenuDestinations([])).toEqual([]);
  });
});
