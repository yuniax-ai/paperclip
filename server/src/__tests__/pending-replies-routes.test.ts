import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const companyId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const mockPendingRepliesService = vi.hoisted(() => ({
  getPendingReplies: vi.fn(),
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
    pendingRepliesService: () => mockPendingRepliesService,
    unblockPathService: () => ({ getTopUnblockers: vi.fn() }),
    workTimelineService: () => ({ getTimeline: vi.fn() }),
  }));
}

let importCounter = 0;

async function createApp(
  actor: Record<string, unknown> = {
    type: "board",
    userId: "user-1",
    source: "local_implicit",
    companyIds: [companyId],
    isInstanceAdmin: false,
  },
) {
  registerMocks();
  importCounter += 1;
  const routeModulePath = `../routes/companies.js?pending-replies-${importCounter}`;
  const middlewareModulePath = `../middleware/index.js?pending-replies-${importCounter}`;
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

describe.sequential("GET /api/companies/:companyId/pending-replies", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("../routes/authz.js");
    vi.doUnmock("../middleware/index.js");
    vi.clearAllMocks();
    mockCompanyService.getById.mockResolvedValue(createCompany());
    mockPendingRepliesService.getPendingReplies.mockResolvedValue([]);
  });

  it("returns 200 with an empty list when no issues are awaiting reply", async () => {
    const app = await createApp();

    const res = await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it("returns items ordered by unblocking impact descending", async () => {
    const app = await createApp();
    const items = [
      {
        id: "issue-5",
        identifier: "TC-5",
        issueNumber: 5,
        title: "High impact question",
        status: "blocked",
        tasksUnblocked: 8,
        questionComment: { id: "comment-1", body: "Which approach do you prefer?", authorType: "agent", createdAt: "2026-01-02T00:00:00.000Z" },
      },
      {
        id: "issue-2",
        identifier: "TC-2",
        issueNumber: 2,
        title: "Low impact question",
        status: "in_progress",
        tasksUnblocked: 1,
        questionComment: { id: "comment-2", body: "Confirm next step.", authorType: "agent", createdAt: "2026-01-01T00:00:00.000Z" },
      },
    ];
    mockPendingRepliesService.getPendingReplies.mockResolvedValue(items);

    const res = await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].tasksUnblocked).toBe(8);
    expect(res.body.items[1].tasksUnblocked).toBe(1);
  });

  it("passes the companyId to the service", async () => {
    const app = await createApp();

    await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(mockPendingRepliesService.getPendingReplies).toHaveBeenCalledWith(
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

    const res = await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(res.status).toBe(403);
    expect(mockPendingRepliesService.getPendingReplies).not.toHaveBeenCalled();
  });

  it("returns 401 when request is unauthenticated", async () => {
    const app = await createApp({ type: "none" });

    const res = await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(res.status).toBe(401);
    expect(mockPendingRepliesService.getPendingReplies).not.toHaveBeenCalled();
  });

  it("each item has the expected shape including questionComment", async () => {
    const app = await createApp();
    const item = {
      id: "issue-42",
      identifier: "TC-42",
      issueNumber: 42,
      title: "Decision needed",
      status: "blocked",
      tasksUnblocked: 3,
      questionComment: {
        id: "comment-99",
        body: "Please choose option A or B.",
        authorType: "agent",
        createdAt: "2026-01-10T00:00:00.000Z",
      },
    };
    mockPendingRepliesService.getPendingReplies.mockResolvedValue([item]);

    const res = await request(app).get(`/api/companies/${companyId}/pending-replies`);

    expect(res.status).toBe(200);
    expect(res.body.items[0]).toEqual({
      id: "issue-42",
      identifier: "TC-42",
      issueNumber: 42,
      title: "Decision needed",
      status: "blocked",
      tasksUnblocked: 3,
      questionComment: {
        id: "comment-99",
        body: "Please choose option A or B.",
        authorType: "agent",
        createdAt: "2026-01-10T00:00:00.000Z",
      },
    });
  });
});
