import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Unlock } from "lucide-react";
import { companiesApi } from "../api/companies";
import { queryKeys } from "../lib/queryKeys";
import { Link } from "@/lib/router";

const STATUS_LABEL: Record<string, string> = {
  todo: "Todo",
  in_progress: "In Progress",
  in_review: "In Review",
  backlog: "Backlog",
};

const STATUS_COLOR: Record<string, string> = {
  todo: "bg-slate-100 text-slate-700",
  in_progress: "bg-blue-100 text-blue-700",
  in_review: "bg-purple-100 text-purple-700",
  backlog: "bg-gray-100 text-gray-600",
};

interface Props {
  companyId: string;
}

export function UnblockPathPanel({ companyId }: Props) {
  const [open, setOpen] = useState(true);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.companies.unblockPath(companyId),
    queryFn: () => companiesApi.getUnblockPath(companyId),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const items = data?.items ?? [];

  if (!isLoading && items.length === 0) return null;

  return (
    <div className="border border-border rounded-md bg-card mb-3">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2.5 text-sm font-medium text-foreground hover:bg-accent/50 rounded-t-md transition-colors"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Unlock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="flex-1 text-left">Unblock path</span>
        {!isLoading && (
          <span className="text-xs text-muted-foreground font-normal mr-1">
            {items.length} task{items.length !== 1 ? "s" : ""}
          </span>
        )}
        {open
          ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        }
      </button>

      {open && (
        <div className="border-t border-border divide-y divide-border">
          {isLoading ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">Loading…</div>
          ) : (
            items.map((item, idx) => (
              <Link
                key={item.id}
                to={`/issues/${item.identifier ?? item.id}`}
                className="flex items-start gap-3 px-3 py-2 hover:bg-accent/40 transition-colors group"
              >
                <span className="shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-semibold mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.identifier && (
                      <span className="text-xs text-muted-foreground font-mono shrink-0">
                        {item.identifier}
                      </span>
                    )}
                    <span className="text-xs font-medium text-foreground truncate group-hover:text-primary transition-colors">
                      {item.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${STATUS_COLOR[item.status] ?? "bg-gray-100 text-gray-600"}`}>
                      {STATUS_LABEL[item.status] ?? item.status}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      unlocks {item.tasksUnblocked} task{item.tasksUnblocked !== 1 ? "s" : ""}
                    </span>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
