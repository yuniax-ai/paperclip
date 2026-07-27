import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockWakeup = vi.hoisted(() => vi.fn(async () => undefined));
const mockFindExistingIssueBlockersResolvedWake = vi.hoisted(() => vi.fn(async () => null));
const mockFindExistingIssueBlockerStrandedWake = vi.hoisted(() => vi.fn(async () => null));
const mockIssueService = vi.hoisted(() => ({
  getAncestors: vi.fn(),
  getById: vi.fn(),
  getByIdentifier: vi.fn(async () => null),
  getComment: vi.fn(),
  getCommentCursor: vi.fn(),
  getRelationSummaries: vi.fn(),
  update: vi.fn(),
  getDependencyReadiness: vi.fn(),
  listWakeableBlockedDependents: vi.fn(),
  listAssignedDependentsBlockedBy: vi.fn(async () => []),
  releaseFromDeadBlocker: vi.fn(async () => null),
  getWakeableParentAfterChildCompletion: vi.fn(),
  findMentionedAgents: vi.fn(async () => []),
}));

vi.mock("../services/index.js", () => ({
  companyService: () => ({
    getById: vi.fn(async () => ({ id: "company-1", attachmentMaxBytes: 10 * 1024 * 1024 })),
  }),
  accessService: () => ({
    canUser: vi.fn(),
    hasPermission: vi.fn(),
  }),
  agentService: () => ({
    getById: vi.fn(),
  }),
  companySkillService: () => ({
    completeTestRunForIssue: vi.fn(async () => null),
  }),
  documentAnnotationService: () => ({ remapOpenThreadsForDocument: async () => [] }),
  documentService: () => ({
    getIssueDocumentPayload: vi.fn(async () => ({})),
  }),
  executionWorkspaceService: () => ({
    getById: vi.fn(),
  }),
  feedbackService: () => ({}),
  goalService: () => ({
    getById: vi.fn(),
    getDefaultCompanyGoal: vi.fn(),
  }),
  heartbeatService: () => ({
    wakeup: mockWakeup,
    reportRunActivity: vi.fn(async () => undefined),
    getRun: vi.fn(async () => null),
    getActiveRunForAgent: vi.fn(async () => null),
    cancelRun: vi.fn(async () => null),
  }),
  getIssueContinuationSummaryDocument: vi.fn(async () => null),
  instanceSettingsService: () => ({
    get: vi.fn(),
    listCompanyIds: vi.fn(),
  }),
  issueApprovalService: () => ({}),
  issueReferenceService: () => ({
    deleteDocumentSource: async () => undefined,
    diffIssueReferenceSummary: () => ({
      addedReferencedIssues: [],
      removedReferencedIssues: [],
      currentReferencedIssues: [],
    }),
    emptySummary: () => ({ outbound: [], inbound: [] }),
    listIssueReferenceSummary: async () => ({ outbound: [], inbound: [] }),
    syncComment: async () => undefined,
    syncDocument: async () => undefined,
    syncIssue: async () => undefined,
  }),
  issueRecoveryActionService: () => ({
    getActiveForIssue: vi.fn(async () => null),
    listActiveForIssues: vi.fn(async () => new Map()),
  }),
  issueThreadInteractionService: () => ({
    listForIssue: vi.fn(async () => []),
    expireRequestConfirmationsSupersededByComment: vi.fn(async () => []),
    expireStaleRequestConfirmationsForIssueDocument: vi.fn(async () => []),
  }),
  issueService: () => mockIssueService,
  logActivity: vi.fn(async () => undefined),
  projectService: () => ({
    getById: vi.fn(),
    listByIds: vi.fn(async () => []),
  }),
  routineService: () => ({
    syncRunStatusForIssue: vi.fn(async () => undefined),
  }),
  workProductService: () => ({
    listForIssue: vi.fn(async () => []),
  }),
}));

vi.mock("../services/issue-dependency-wakeups.js", async () => {
  const actual = await vi.importActual<typeof import("../services/issue-dependency-wakeups.js")>(
    "../services/issue-dependency-wakeups.js",
  );
  return {
    ...actual,
    findExistingIssueBlockersResolvedWake: mockFindExistingIssueBlockersResolvedWake,
    findExistingIssueBlockerStrandedWake: mockFindExistingIssueBlockerStrandedWake,
  };
});

async function createApp() {
  const emptyRows: unknown[] = [];
  const whereResult: Record<string, unknown> = {
    limit: vi.fn(async () => emptyRows),
    then: async (resolve: (rows: unknown[]) => unknown) => resolve(emptyRows),
  };
  whereResult.orderBy = vi.fn(async () => emptyRows);
  const query: Record<string, unknown> = {};
  query.innerJoin = vi.fn(() => query);
  query.where = vi.fn(() => whereResult);
  const routeDb = {
    select: vi.fn(() => ({
      from: vi.fn(() => query),
    })),
  };
  const [{ issueRoutes }, { errorHandler }] = await Promise.all([
    vi.importActual<typeof import("../routes/issues.js")>("../routes/issues.js"),
    vi.importActual<typeof import("../middleware/index.js")>("../middleware/index.js"),
  ]);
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
  app.use("/api", issueRoutes(routeDb as any, {} as any));
  app.use(errorHandler);
  return app;
}

describe("issue dependency wakeups in issue routes", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("../routes/issues.js");
    vi.doUnmock("../routes/authz.js");
    vi.doUnmock("../middleware/index.js");
    vi.clearAllMocks();
    mockFindExistingIssueBlockersResolvedWake.mockResolvedValue(null);
    mockIssueService.getAncestors.mockResolvedValue([]);
    mockIssueService.getComment.mockResolvedValue(null);
    mockIssueService.getCommentCursor.mockResolvedValue({
      totalComments: 0,
      latestCommentId: null,
      latestCommentAt: null,
    });
    mockIssueService.getRelationSummaries.mockResolvedValue({ blockedBy: [], blocks: [] });
    mockIssueService.getDependencyReadiness.mockResolvedValue({
      issueId: "issue-1",
      blockerIssueIds: [],
      unresolvedBlockerIssueIds: [],
      unresolvedBlockerCount: 0,
      pendingFinalizeBlockerIssueIds: [],
      allBlockersDone: true,
      isDependencyReady: true,
    });
    mockIssueService.listWakeableBlockedDependents.mockResolvedValue([]);
    mockIssueService.listAssignedDependentsBlockedBy.mockResolvedValue([]);
    mockIssueService.releaseFromDeadBlocker.mockResolvedValue(null);
    mockIssueService.getWakeableParentAfterChildCompletion.mockResolvedValue(null);
    mockFindExistingIssueBlockerStrandedWake.mockResolvedValue(null);
  });

  it("wakes dependents when the final blocker transitions to done", async () => {
    mockIssueService.getById.mockResolvedValue({
      id: "issue-1",
      companyId: "company-1",
      identifier: "PAP-100",
      title: "Finish blocker",
      description: null,
      status: "blocked",
      priority: "medium",
      parentId: null,
      assigneeAgentId: "agent-1",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.update.mockResolvedValue({
      id: "issue-1",
      companyId: "company-1",
      identifier: "PAP-100",
      title: "Finish blocker",
      description: null,
      status: "done",
      priority: "medium",
      parentId: null,
      assigneeAgentId: "agent-1",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.listWakeableBlockedDependents.mockResolvedValue([
      {
        id: "issue-2",
        assigneeAgentId: "agent-2",
        blockerIssueIds: ["issue-1", "issue-3"],
      },
    ]);

    const res = await request(await createApp()).patch("/api/issues/issue-1").send({ status: "done" });
    expect(res.status).toBe(200);
    await vi.waitFor(() => {
      expect(mockWakeup).toHaveBeenCalledWith(
        "agent-2",
        expect.objectContaining({
          reason: "issue_blockers_resolved",
          payload: expect.objectContaining({
            issueId: "issue-2",
            resolvedBlockerIssueId: "issue-1",
          }),
        }),
      );
    });
  // eslint-disable-next-line no-magic-numbers
  }, 10000);

  it("wakes an assigned blocked issue when blockers are applied after the blocker is already done", async () => {
    const parentIssueId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const childIssueId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    mockIssueService.getById.mockResolvedValue({
      id: parentIssueId,
      companyId: "company-1",
      identifier: "PAP-200",
      title: "Blocked after completion",
      description: null,
      status: "todo",
      priority: "medium",
      parentId: null,
      assigneeAgentId: "agent-2",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.update.mockResolvedValue({
      id: parentIssueId,
      companyId: "company-1",
      identifier: "PAP-200",
      title: "Blocked after completion",
      description: null,
      status: "blocked",
      priority: "medium",
      parentId: null,
      assigneeAgentId: "agent-2",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.getDependencyReadiness.mockResolvedValue({
      issueId: parentIssueId,
      blockerIssueIds: [childIssueId],
      unresolvedBlockerIssueIds: [],
      unresolvedBlockerCount: 0,
      pendingFinalizeBlockerIssueIds: [],
      allBlockersDone: true,
      isDependencyReady: true,
    });

    const res = await request(await createApp())
      .patch(`/api/issues/${parentIssueId}`)
      .send({
        status: "blocked",
        blockedByIssueIds: [childIssueId],
        unblockDescriptor: { owner: "board", action: "Review the restored dependency" },
      });

    expect(res.status).toBe(200);
    await vi.waitFor(() => {
      expect(mockWakeup).toHaveBeenCalledWith(
        "agent-2",
        expect.objectContaining({
          reason: "issue_blockers_resolved",
          payload: expect.objectContaining({
            issueId: parentIssueId,
            resolvedBlockerIssueId: childIssueId,
            mutation: "blocked_dependency_restored",
          }),
          contextSnapshot: expect.objectContaining({
            source: "issue.blockers_restored",
          }),
        }),
      );
    });
  });

  it("wakes the parent when all direct children become terminal", async () => {
    mockIssueService.getById.mockResolvedValue({
      id: "child-1",
      companyId: "company-1",
      identifier: "PAP-101",
      title: "Last child",
      description: null,
      status: "in_progress",
      priority: "medium",
      parentId: "parent-1",
      assigneeAgentId: "agent-1",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.update.mockResolvedValue({
      id: "child-1",
      companyId: "company-1",
      identifier: "PAP-101",
      title: "Last child",
      description: null,
      status: "done",
      priority: "medium",
      parentId: "parent-1",
      assigneeAgentId: "agent-1",
      assigneeUserId: null,
      createdByAgentId: null,
      createdByUserId: null,
      executionWorkspaceId: null,
      labels: [],
      labelIds: [],
    });
    mockIssueService.getWakeableParentAfterChildCompletion.mockResolvedValue({
      id: "parent-1",
      assigneeAgentId: "agent-9",
      childIssueIds: ["child-0", "child-1"],
      childIssueSummaries: [
        {
          id: "child-0",
          identifier: "PAP-100",
          title: "First child",
          status: "done",
          priority: "medium",
          assigneeAgentId: "agent-1",
          assigneeUserId: null,
          updatedAt: new Date("2026-04-18T12:00:00.000Z"),
          summary: "First child finished.",
        },
        {
          id: "child-1",
          identifier: "PAP-101",
          title: "Last child",
          status: "done",
          priority: "medium",
          assigneeAgentId: "agent-1",
          assigneeUserId: null,
          updatedAt: new Date("2026-04-18T12:05:00.000Z"),
          summary: "Last child finished.",
        },
      ],
      childIssueSummaryTruncated: false,
    });

    const res = await request(await createApp()).patch("/api/issues/child-1").send({ status: "done" });
    expect(res.status).toBe(200);
    await vi.waitFor(() => {
      expect(mockWakeup).toHaveBeenCalledWith(
        "agent-9",
        expect.objectContaining({
          reason: "issue_children_completed",
          payload: expect.objectContaining({
            issueId: "parent-1",
            completedChildIssueId: "child-1",
            childIssueSummaries: expect.arrayContaining([
              expect.objectContaining({ identifier: "PAP-101", summary: "Last child finished." }),
            ]),
          }),
          contextSnapshot: expect.objectContaining({
            childIssueSummaries: expect.arrayContaining([
              expect.objectContaining({ identifier: "PAP-100", summary: "First child finished." }),
            ]),
          }),
        }),
      );
    });
  });

  // Bug #9811 — blocked dependents must be woken when their blocker is cancelled
  describe("becameCancelled: stranded dependent wakeups", () => {
    function makeBlockerIssue(overrides: Record<string, unknown> = {}) {
      return {
        id: "blocker-1",
        companyId: "company-1",
        identifier: "PAP-10",
        title: "Blocker task",
        description: null,
        status: "in_progress",
        priority: "medium",
        parentId: null,
        assigneeAgentId: "agent-blocker",
        assigneeUserId: null,
        createdByAgentId: null,
        createdByUserId: null,
        executionWorkspaceId: null,
        labels: [],
        labelIds: [],
        ...overrides,
      };
    }

    it("wakes an assigned blocked dependent when its only blocker is cancelled", async () => {
      mockIssueService.getById.mockResolvedValue(makeBlockerIssue({ status: "in_progress" }));
      mockIssueService.update.mockResolvedValue(makeBlockerIssue({ status: "cancelled" }));
      mockIssueService.listAssignedDependentsBlockedBy.mockResolvedValue([
        { id: "dep-1", assigneeAgentId: "agent-dep", companyId: "company-1" },
      ]);
      mockIssueService.releaseFromDeadBlocker.mockResolvedValue({
        remainingBlockerIssueIds: [],
        transitionedToTodo: true,
      });

      const res = await request(await createApp())
        .patch("/api/issues/blocker-1")
        .send({ status: "cancelled" });
      expect(res.status).toBe(200);
      await vi.waitFor(() => {
        expect(mockWakeup).toHaveBeenCalledWith(
          "agent-dep",
          expect.objectContaining({
            reason: "issue_blocker_stranded",
            payload: expect.objectContaining({
              issueId: "dep-1",
              deadBlockerIssueId: "blocker-1",
              remainingBlockerIssueIds: [],
              mutation: "blocker_cancelled",
            }),
            contextSnapshot: expect.objectContaining({
              source: "issue.blocker_cancelled",
              deadBlockerIssueId: "blocker-1",
              remainingBlockerIssueIds: [],
            }),
          }),
        );
      });
    });

    it("notifies dependent even when it has remaining blockers, passing the remaining list", async () => {
      mockIssueService.getById.mockResolvedValue(makeBlockerIssue({ status: "in_progress" }));
      mockIssueService.update.mockResolvedValue(makeBlockerIssue({ status: "cancelled" }));
      mockIssueService.listAssignedDependentsBlockedBy.mockResolvedValue([
        { id: "dep-2", assigneeAgentId: "agent-dep2", companyId: "company-1" },
      ]);
      // One remaining blocker — not yet unblocked
      mockIssueService.releaseFromDeadBlocker.mockResolvedValue({
        remainingBlockerIssueIds: ["other-blocker"],
        transitionedToTodo: false,
      });

      const res = await request(await createApp())
        .patch("/api/issues/blocker-1")
        .send({ status: "cancelled" });
      expect(res.status).toBe(200);
      await vi.waitFor(() => {
        expect(mockWakeup).toHaveBeenCalledWith(
          "agent-dep2",
          expect.objectContaining({
            reason: "issue_blocker_stranded",
            payload: expect.objectContaining({
              issueId: "dep-2",
              deadBlockerIssueId: "blocker-1",
              remainingBlockerIssueIds: ["other-blocker"],
            }),
          }),
        );
      });
    });

    it("skips the wake for a dependent when releaseFromDeadBlocker returns null (already terminal)", async () => {
      mockIssueService.getById.mockResolvedValue(makeBlockerIssue({ status: "in_progress" }));
      mockIssueService.update.mockResolvedValue(makeBlockerIssue({ status: "cancelled" }));
      mockIssueService.listAssignedDependentsBlockedBy.mockResolvedValue([
        { id: "dep-3", assigneeAgentId: "agent-dep3", companyId: "company-1" },
      ]);
      // null means the dependent was already done/cancelled when we tried to release
      mockIssueService.releaseFromDeadBlocker.mockResolvedValue(null);

      const res = await request(await createApp())
        .patch("/api/issues/blocker-1")
        .send({ status: "cancelled" });
      expect(res.status).toBe(200);
      // No wake should fire
      await new Promise((r) => setTimeout(r, 50));
      expect(mockWakeup).not.toHaveBeenCalledWith(
        "agent-dep3",
        expect.objectContaining({ reason: "issue_blocker_stranded" }),
      );
    });

    it("continues to the next dependent when releaseFromDeadBlocker throws", async () => {
      mockIssueService.getById.mockResolvedValue(makeBlockerIssue({ status: "in_progress" }));
      mockIssueService.update.mockResolvedValue(makeBlockerIssue({ status: "cancelled" }));
      mockIssueService.listAssignedDependentsBlockedBy.mockResolvedValue([
        { id: "dep-err", assigneeAgentId: "agent-err", companyId: "company-1" },
        { id: "dep-ok", assigneeAgentId: "agent-ok", companyId: "company-1" },
      ]);
      mockIssueService.releaseFromDeadBlocker
        .mockRejectedValueOnce(new Error("db lock timeout"))
        .mockResolvedValueOnce({ remainingBlockerIssueIds: [], transitionedToTodo: true });

      const res = await request(await createApp())
        .patch("/api/issues/blocker-1")
        .send({ status: "cancelled" });
      expect(res.status).toBe(200);
      // First dependent errored — no wake for it
      await new Promise((r) => setTimeout(r, 50));
      expect(mockWakeup).not.toHaveBeenCalledWith(
        "agent-err",
        expect.objectContaining({ reason: "issue_blocker_stranded" }),
      );
      // Second dependent succeeded — wake was sent
      await vi.waitFor(() => {
        expect(mockWakeup).toHaveBeenCalledWith(
          "agent-ok",
          expect.objectContaining({ reason: "issue_blocker_stranded" }),
        );
      });
    });

    it("does not fire stranded wakes when transition is done (not cancelled)", async () => {
      mockIssueService.getById.mockResolvedValue(makeBlockerIssue({ status: "in_progress" }));
      mockIssueService.update.mockResolvedValue(makeBlockerIssue({ status: "done" }));
      // listWakeableBlockedDependents is the done path; listAssignedDependentsBlockedBy is the cancelled path
      mockIssueService.listWakeableBlockedDependents.mockResolvedValue([
        { id: "dep-done", assigneeAgentId: "agent-done", blockerIssueIds: ["blocker-1"] },
      ]);

      const res = await request(await createApp())
        .patch("/api/issues/blocker-1")
        .send({ status: "done" });
      expect(res.status).toBe(200);
      await new Promise((r) => setTimeout(r, 50));
      // Stranded wake must NOT be emitted — only the resolved wake is
      expect(mockWakeup).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ reason: "issue_blocker_stranded" }),
      );
    });
  });
});
