import { sql } from "drizzle-orm";
import type { Db } from "@paperclipai/db";

export interface UnblockPathEntry {
  id: string;
  identifier: string | null;
  issueNumber: number | null;
  title: string;
  status: string;
  tasksUnblocked: number;
}

export function unblockPathService(db: Db) {
  return {
    async getTopUnblockers(companyId: string, limit = 15): Promise<UnblockPathEntry[]> {
      const rows = await db.execute<{
        id: string;
        identifier: string | null;
        issue_number: number | null;
        title: string;
        status: string;
        tasks_unblocked: number;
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
        )
        SELECT i.id,
               i.identifier,
               i.issue_number,
               i.title,
               i.status,
               impact.tasks_unblocked
        FROM impact
        JOIN issues i ON i.id = impact.task_id
        WHERE i.status IN ('todo', 'in_progress', 'in_review', 'backlog')
          AND i.company_id = ${companyId}
        ORDER BY impact.tasks_unblocked DESC, i.issue_number ASC
        LIMIT ${limit}
      `);

      return rows.map((row) => ({
        id: row.id,
        identifier: row.identifier ?? null,
        issueNumber: row.issue_number != null ? Number(row.issue_number) : null,
        title: row.title,
        status: row.status,
        tasksUnblocked: Number(row.tasks_unblocked),
      }));
    },
  };
}
