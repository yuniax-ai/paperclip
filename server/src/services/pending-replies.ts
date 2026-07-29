import { sql } from "drizzle-orm";
import type { Db } from "@paperclipai/db";

export interface PendingReplyItem {
  id: string;
  identifier: string | null;
  issueNumber: number | null;
  title: string;
  status: string;
  tasksUnblocked: number;
  questionComment: {
    id: string;
    body: string;
    authorType: string;
    createdAt: string;
  };
}

export function pendingRepliesService(db: Db) {
  return {
    async getPendingReplies(companyId: string, limit = 50): Promise<PendingReplyItem[]> {
      const rows = await db.execute<{
        id: string;
        identifier: string | null;
        issue_number: number | null;
        title: string;
        status: string;
        tasks_unblocked: number;
        comment_id: string;
        comment_body: string;
        comment_author_type: string;
        comment_created_at: string;
      }>(sql`
        WITH RECURSIVE
        blocks AS (
          SELECT ir.issue_id  AS blocker_id,
                 ir.related_issue_id AS blocked_id
          FROM issue_relations ir
          WHERE ir.company_id = ${companyId}
            AND ir.type = 'blocks'
        ),
        reachable(root_id, reached_id) AS (
          SELECT blocker_id, blocked_id FROM blocks
          UNION
          SELECT r.root_id, b.blocked_id
          FROM reachable r
          JOIN blocks b ON b.blocker_id = r.reached_id
        ),
        impact AS (
          SELECT r.root_id AS task_id,
                 COUNT(DISTINCT r.reached_id) AS tasks_unblocked
          FROM reachable r
          JOIN issues unblocked ON unblocked.id = r.reached_id
            AND unblocked.status = 'blocked'
          GROUP BY r.root_id
        ),
        latest_comment AS (
          SELECT DISTINCT ON (ic.issue_id)
            ic.issue_id,
            ic.id          AS comment_id,
            ic.body        AS comment_body,
            ic.author_type AS comment_author_type,
            ic.created_at  AS comment_created_at
          FROM issue_comments ic
          WHERE ic.company_id = ${companyId}
            AND ic.deleted_at IS NULL
            AND ic.author_type IN ('agent', 'system')
          ORDER BY ic.issue_id, ic.created_at DESC
        )
        SELECT i.id,
               i.identifier,
               i.issue_number,
               i.title,
               i.status,
               COALESCE(impact.tasks_unblocked, 0) AS tasks_unblocked,
               lc.comment_id,
               lc.comment_body,
               lc.comment_author_type,
               lc.comment_created_at
        FROM latest_comment lc
        JOIN issues i ON i.id = lc.issue_id
        LEFT JOIN impact ON impact.task_id = i.id
        WHERE i.company_id = ${companyId}
          AND i.status NOT IN ('done', 'cancelled')
          AND NOT EXISTS (
            SELECT 1 FROM issue_comments ic2
            WHERE ic2.issue_id = i.id
              AND ic2.author_type = 'user'
              AND ic2.created_at > lc.comment_created_at
              AND ic2.deleted_at IS NULL
          )
        ORDER BY tasks_unblocked DESC, i.issue_number ASC
        LIMIT ${limit}
      `);

      return rows.map((row) => ({
        id: row.id,
        identifier: row.identifier ?? null,
        issueNumber: row.issue_number != null ? Number(row.issue_number) : null,
        title: row.title,
        status: row.status,
        tasksUnblocked: Number(row.tasks_unblocked),
        questionComment: {
          id: row.comment_id,
          body: row.comment_body,
          authorType: row.comment_author_type,
          createdAt: typeof row.comment_created_at === "string"
            ? row.comment_created_at
            : (row.comment_created_at as Date).toISOString(),
        },
      }));
    },
  };
}
