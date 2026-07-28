import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const companyId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const mockUnblockPathService = vi.hoisted(() => ({
  getTopUnblockers: vi.fn(),
}));

const mockCompanyService = vi.hoisted(() => ({
  getById: vi.fn(),
}));

const mockAccessService = vi.hoisted(() => ({
  ensureMembership: vi.fn(),
  ensureRoleDefaultGrants: vi.fn(),
}));

function registerMocks() {
  vi.doMock("../services/index.js", () => ({
    accessService: () => mockAccessService,
    agentService: () => ({ getById: vi.fn() }),
    budgetService: () => ({ upsertPolicy: vi.fn() }),
    companyArtifactsService: () => ({ list: vi.fn() }),
    companyPortabilityService: () => ({
      exportBundle: vi.fn(),
      previewExport: vi.fn(),
      previewImport: vi.fn(),
      importBundle: vi.fn(),
    }),
    companyService: () => mockCompanyService,
    feedbackService: () => ({ listFeedbackTraces: vi.fn() }),
    logActivity: vi.fn(),
    unblockPathService: () => mockUnblockPathService,
    workTimelineService: () => ({ getTimeline: vi.fn() }),
  }));
}

let importCounter = 0;

async function createApp(actor: Record<string, unknown> = {
  type: "board",
  userId: "user-1",
  source: "local_implicit",
  companyIds: [companyId],
  isInstanceAdmin: false,
}) {
  registerMocks();
  importCounter += 1;
  const routeModulePath = `../routes/companies.js?unblock-path-${importCounter}`;
  const middlewareModulePath = `../middleware/index.js?unblock-path-${importCounter}`;
  const [{ companyRoutes }, { errorHandler }] = await Promise.all([
    import(routeModulePath) as Promise<typeof import("../routes/companies.js")>,
    import(middlewareModulePath) as Promise<typeof import("../middleware/index.js")>,
  ]);
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).actor = actor;
    next();
  });
  app.use("/api/companies", companyRoutes({} as any));
  app.use(errorHandler);
  return app;
}

function createCompany() {
  return {
    id: companyId,
    name: "Test Company",
    description: null,
    status: "active",
    issuePrefix: "TC",
    issueCounter: 1,
    budgetMonthlyCents: 0,
    spentMonthlyCents: 0,
    requireBoardApprovalForNewAgents: false,
    feedbackDataSharingEnabled: false,
    brandColor: null,
    logoAssetId: null,
    logoUrl: null,
    attachmentMaxBytes: 25_000_000,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

describe.sequential("GET /api/companies/:companyId/unblock-path", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("../routes/authz.js");
    vi.doUnmock("../middleware/index.js");
    vi.clearAllMocks();
    mockCompanyService.getById.mockResolvedValue(createCompany());
    mockUnblockPathService.getTopUnblockers.mockResolvedValue([]);
  });

  it("returns 200 with an empty list when no tasks have blocked dependents", async () => {
    const app = await createApp();
    mockUnblockPathService.getTopUnblockers.mockResolvedValue([]);

    const res = await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it("returns tasks ranked by transitive unblocking impact, highest first", async () => {
    const app = await createApp();
    const items = [
      { id: "issue-3", issueNumber: 3, title: "Root blocker", status: "in_progress", tasksUnblocked: 5 },
      { id: "issue-1", issueNumber: 1, title: "Mid blocker", status: "todo", tasksUnblocked: 2 },
      { id: "issue-7", issueNumber: 7, title: "Leaf unblocker", status: "backlog", tasksUnblocked: 1 },
    ];
    mockUnblockPathService.getTopUnblockers.mockResolvedValue(items);

    const res = await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items[0].tasksUnblocked).toBe(5);
    expect(res.body.items[0].title).toBe("Root blocker");
    expect(res.body.items[1].tasksUnblocked).toBe(2);
    expect(res.body.items[2].tasksUnblocked).toBe(1);
  });

  it("passes the companyId to the service", async () => {
    const app = await createApp();
    mockUnblockPathService.getTopUnblockers.mockResolvedValue([]);

    await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(mockUnblockPathService.getTopUnblockers).toHaveBeenCalledWith(
      companyId,
      expect.anything(),
    );
  });

  it("returns 403 when board user does not have access to the company", async () => {
    const app = await createApp({
      type: "board",
      userId: "user-2",
      source: "session",
      companyIds: ["other-company-id"],
      isInstanceAdmin: false,
    });

    const res = await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(res.status).toBe(403);
    expect(mockUnblockPathService.getTopUnblockers).not.toHaveBeenCalled();
  });

  it("returns 401 when request is unauthenticated", async () => {
    const app = await createApp({ type: "none" });

    const res = await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(res.status).toBe(401);
    expect(mockUnblockPathService.getTopUnblockers).not.toHaveBeenCalled();
  });

  it("each item has the expected shape", async () => {
    const app = await createApp();
    const item = {
      id: "issue-42",
      issueNumber: 42,
      title: "Key blocker task",
      status: "todo",
      tasksUnblocked: 7,
    };
    mockUnblockPathService.getTopUnblockers.mockResolvedValue([item]);

    const res = await request(app).get(`/api/companies/${companyId}/unblock-path`);

    expect(res.status).toBe(200);
    expect(res.body.items[0]).toEqual({
      id: "issue-42",
      issueNumber: 42,
      title: "Key blocker task",
      status: "todo",
      tasksUnblocked: 7,
    });
  });
});
