import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { models as openCodeFallbackModels } from "@paperclipai/adapter-opencode-local";
import type { ServerAdapterModule } from "../adapters/index.js";

vi.mock("acpx/runtime", () => ({
  createAcpRuntime: vi.fn(),
  createAgentRegistry: vi.fn(),
  createRuntimeStore: vi.fn(),
  isAcpRuntimeError: vi.fn(() => false),
}));

const mockAccessService = vi.hoisted(() => ({
  decide: vi.fn(),
  canUser: vi.fn(),
  hasPermission: vi.fn(),
  ensureMembership: vi.fn(),
  setPrincipalPermission: vi.fn(),
}));

const mockCompanySkillService = vi.hoisted(() => ({
  listRuntimeSkillEntries: vi.fn(),
  resolveRequestedSkillKeys: vi.fn(),
}));

const mockSecretService = vi.hoisted(() => ({
  normalizeAdapterConfigForPersistence: vi.fn(async (_companyId: string, config: Record<string, unknown>) => config),
  resolveAdapterConfigForRuntime: vi.fn(async (_companyId: string, config: Record<string, unknown>) => ({ config })),
}));
const mockEnvironmentService = vi.hoisted(() => ({
  getById: vi.fn(),
}));
const mockListOpenCodeModels = vi.hoisted(() => vi.fn());

const mockAgentInstructionsService = vi.hoisted(() => ({
  materializeManagedBundle: vi.fn(),
  getBundle: vi.fn(),
  readFile: vi.fn(),
  updateBundle: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  exportFiles: vi.fn(),
  ensureManagedBundle: vi.fn(),
}));

const mockBudgetService = vi.hoisted(() => ({
  upsertPolicy: vi.fn(),
}));

const mockHeartbeatService = vi.hoisted(() => ({
  cancelActiveForAgent: vi.fn(),
}));

const mockIssueApprovalService = vi.hoisted(() => ({
  linkManyForApproval: vi.fn(),
}));

const mockApprovalService = vi.hoisted(() => ({
  create: vi.fn(),
  getById: vi.fn(),
}));

const mockInstanceSettingsService = vi.hoisted(() => ({
  getGeneral: vi.fn(async () => ({ censorUsernameInLogs: false })),
}));

const mockLogActivity = vi.hoisted(() => vi.fn());
const mockSelect = vi.hoisted(() => vi.fn());
const mockCredential = vi.hoisted(() => vi.fn());

function registerModuleMocks() {
  vi.doMock("@paperclipai/adapter-opencode-local/server", async () => {
    const actual = await vi.importActual<typeof import("@paperclipai/adapter-opencode-local/server")>("@paperclipai/adapter-opencode-local/server");
    return {
      ...actual,
      listOpenCodeModels: mockListOpenCodeModels,
    };
  });

  vi.doMock("../services/index.js", () => ({
    agentService: () => ({}),
    agentInstructionsService: () => mockAgentInstructionsService,
    accessService: () => mockAccessService,
    approvalService: () => mockApprovalService,
    builtInAgentService: () => ({ ensureCompanyDefaultAgentGrants: vi.fn() }),
    companySkillService: () => mockCompanySkillService,
    budgetService: () => mockBudgetService,
    heartbeatService: () => mockHeartbeatService,
    issueApprovalService: () => mockIssueApprovalService,
    issueService: () => ({}),
    logActivity: mockLogActivity,
    secretService: () => mockSecretService,
    syncInstructionsBundleConfigFromFilePath: vi.fn((_agent, config) => config),
    workspaceOperationService: () => ({}),
  }));

  vi.doMock("../services/instance-settings.js", () => ({
    instanceSettingsService: () => mockInstanceSettingsService,
  }));

  vi.doMock("../services/ai-connections.js", async () => {
    const actual = await vi.importActual<typeof import("../services/ai-connections.js")>("../services/ai-connections.js");
    return { ...actual, aiConnectionService: () => ({ select: mockSelect, credential: mockCredential }) };
  });

  vi.doMock("../routes/ai-connections.js", async () => {
    const actual = await vi.importActual<typeof import("../routes/ai-connections.js")>("../routes/ai-connections.js");
    return { ...actual, canInstallSharedAiConnectionForNewAgent: vi.fn(async () => true) };
  });

  vi.doMock("../services/environments.js", () => ({
    environmentService: () => mockEnvironmentService,
  }));
}

registerModuleMocks();
const [{ agentRoutes }, { errorHandler }] = await Promise.all([
  vi.importActual<typeof import("../routes/agents.js")>("../routes/agents.js"),
  vi.importActual<typeof import("../middleware/index.js")>("../middleware/index.js"),
]);

// irris: a Claude API-key account lists the models Anthropic offers that key (IRRISketch todo 2026-12-11_11/01).
const SECRET = "sk-ant-irris-test-key";
const TEAM = { mode: "shared", provider: "anthropic", method: "api_key", connectionId: "11111111-1111-4111-8111-111111111111", grantId: "22222222-2222-4222-8222-222222222222" };
const SUBSCRIPTION = { mode: "shared", provider: "anthropic", method: "subscription", connectionId: "33333333-3333-4333-8333-333333333333", grantId: "44444444-4444-4444-8444-444444444444" };
const mockFetch = vi.fn();

async function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).actor = {
      type: "board",
      userId: "local-board",
      companyIds: ["company-1"],
      source: "local_implicit",
      isInstanceAdmin: false,
    };
    next();
  });
  app.use("/api", agentRoutes({} as any));
  app.use(errorHandler);
  return app;
}

async function requestApp(
  app: express.Express,
  buildRequest: (baseUrl: string) => request.Test,
) {
  const { createServer } = await vi.importActual<typeof import("node:http")>("node:http");
  const server = createServer(app);
  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected HTTP server to listen on a TCP port");
    }
    return await buildRequest(`http://127.0.0.1:${address.port}`);
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }
  }
}

const modelsUrl = (binding: unknown, extra = "") =>
  `/api/companies/company-1/adapters/paperclip_runner/models?provider=acpx&acpxAgent=claude&aiConnection=${encodeURIComponent(JSON.stringify(binding))}${extra}`;

describe("models route: a Claude API-key account's own list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccessService.decide.mockResolvedValue({ allowed: true });
    mockAccessService.canUser.mockResolvedValue(true);
    mockAccessService.hasPermission.mockResolvedValue(true);
    mockEnvironmentService.getById.mockResolvedValue(null);
    mockSelect.mockResolvedValue({ connection: { config: { ai: { provider: "anthropic", method: "api_key" } } }, grant: {} });
    mockCredential.mockResolvedValue(SECRET);
    vi.stubGlobal("fetch", mockFetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("answers with the models Anthropic offers this account, read with its key, and never returns the key", async () => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ data: [
      { type: "model", id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5" },
      { type: "model", id: "claude-opus-5-5", display_name: "Claude Opus 5.5" },
    ] }), { status: 200 }));
    const res = await requestApp(await createApp(), base => request(base).get(modelsUrl(TEAM, "&refresh=1")));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual([{ id: "claude-haiku-5-5", label: "Claude Haiku 5.5" }, { id: "claude-opus-5-5", label: "Claude Opus 5.5" }]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toBe("https://api.anthropic.com/v1/models?limit=1000");
    expect((init as RequestInit).headers).toMatchObject({ "x-api-key": SECRET, "anthropic-version": "2023-06-01" });
    expect(mockSelect).toHaveBeenCalledWith(expect.objectContaining({ companyId: "company-1", binding: TEAM, runnerProvider: "acpx", acpxAgent: "claude" }));
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
  });

  it("keeps the shipped list when Anthropic refuses", async () => {
    mockFetch.mockResolvedValue(new Response("{}", { status: 401 }));
    const res = await requestApp(await createApp(), base => request(base).get(modelsUrl(TEAM, "&refresh=1")));
    expect(res.status).toBe(200);
    expect(res.body.map((model: { id: string }) => model.id)).toContain("claude-opus-5-5");
    expect(res.body.map((model: { id: string }) => model.id)).not.toContain("claude-haiku-5-5");
  });

  it("keeps the shipped list for a caller who may not set up agents", async () => {
    mockAccessService.decide.mockResolvedValue({ allowed: false, reason: "deny_missing_grant", explanation: "no" });
    const res = await requestApp(await createApp(), base => request(base).get(modelsUrl(TEAM, "&refresh=1")));
    expect(res.status).toBe(200);
    expect(mockCredential).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("does not read a subscription account's credential", async () => {
    const res = await requestApp(await createApp(), base => request(base).get(modelsUrl(SUBSCRIPTION)));
    expect(res.status).toBe(200);
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockCredential).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(res.body.map((model: { id: string }) => model.id)).toContain("claude-opus-5-5");
  });
});
