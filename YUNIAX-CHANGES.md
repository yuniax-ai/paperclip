# Yuniax fork — changes vs upstream

This file tracks every intentional divergence from `paperclipai/paperclip`.
Update it whenever a change is made that is NOT intended for upstream.

## tsconfig.json

**Removed:** `{ "path": "./packages/adapters/droid-local" }`

**Why:** `droid-local` is a private adapter that paperclipai does not publish in
the public repo. The reference causes `tsc` to fail in CI.

**Merge impact:** When pulling from upstream, if `tsconfig.json` is updated,
re-check that `droid-local` is not re-added. Keep it out.

---

## .github/workflows/joe-deploy.yml (new file)

**Added:** CI/CD pipeline that runs on push to `joe/production`.

- Runs `pnpm --filter server tsc --noEmit` and `pnpm --filter server test --run`
- On success, builds Docker image and pushes to `ghcr.io/yuniax-ai/paperclip:joe-production`
- Watchtower on Joe VPS polls GHCR every 5 min and auto-deploys new images

**Why:** Not intended for upstream. Joe VPS deployment infrastructure.

**Merge impact:** No conflict expected — upstream has no file at this path.

---

## Pending for upstream (intended as PRs)

### fix/9811-blocker-cancel-wake

**Files changed:**
- `server/src/services/issue-dependency-wakeups.ts` — adds `ISSUE_BLOCKER_STRANDED_WAKE_REASON`, `buildIssueBlockerStrandedWakeIdempotencyKey`, `findExistingIssueBlockerStrandedWake`
- `server/src/services/issues.ts` — adds `listAssignedDependentsBlockedBy`, `releaseFromDeadBlocker`
- `server/src/services/heartbeat.ts` — adds `becameCancelled` path that wakes blocked dependents
- `server/src/routes/issues.ts` — wires `becameCancelled` into the issue status transition route
- `server/src/services/recovery/service.ts` — handles stranded dependents on recovery
- `server/src/__tests__/issue-dependency-wakeups-routes.test.ts` — integration tests for the new path

**Status:** On branch `fix/9811-blocker-cancel-wake`. Not yet on `joe/production`.
To deploy: `git checkout joe/production && git merge fix/9811-blocker-cancel-wake`
