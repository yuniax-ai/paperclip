import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, ChevronLeft, ChevronRight, X, ExternalLink, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { companiesApi } from "../api/companies";
import { issuesApi } from "../api/issues";
import { queryKeys } from "../lib/queryKeys";
import { Link } from "@/lib/router";
import { MarkdownBody } from "./MarkdownBody";

const STATUS_COLOR: Record<string, string> = {
  todo: "bg-slate-100 text-slate-700",
  in_progress: "bg-blue-100 text-blue-700",
  in_review: "bg-purple-100 text-purple-700",
  backlog: "bg-gray-100 text-gray-600",
  blocked: "bg-red-100 text-red-700",
};

const STATUS_LABEL: Record<string, string> = {
  todo: "Todo",
  in_progress: "In Progress",
  in_review: "In Review",
  backlog: "Backlog",
  blocked: "Blocked",
};

interface Props {
  companyId: string;
}

export function DecisionQueue({ companyId }: Props) {
  const [open, setOpen] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [reply, setReply] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.companies.pendingReplies(companyId),
    queryFn: () => companiesApi.getPendingReplies(companyId),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const allItems = data?.items ?? [];
  const items = allItems.filter((item) => !skipped.has(item.id));
  const total = items.length;
  const current = items[currentIdx] ?? null;

  useEffect(() => {
    if (open && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [open, currentIdx]);

  useEffect(() => {
    if (open) setCurrentIdx(0);
  }, [open]);

  const submitMutation = useMutation({
    mutationFn: ({ issueId, body }: { issueId: string; body: string }) =>
      issuesApi.addComment(issueId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.companies.pendingReplies(companyId),
      });
      setReply("");
      goNext();
    },
  });

  function goNext() {
    if (currentIdx < total - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      setOpen(false);
    }
  }

  function goPrev() {
    if (currentIdx > 0) setCurrentIdx((i) => i - 1);
  }

  function handleSkip() {
    if (!current) return;
    setSkipped((s) => new Set(s).add(current.id));
    if (currentIdx >= total - 1) {
      setOpen(false);
    }
    // currentIdx stays same but items array shrinks, naturally showing next
  }

  function handleSubmit() {
    if (!current || !reply.trim()) return;
    submitMutation.mutate({ issueId: current.id, body: reply.trim() });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  }

  if (isLoading || total === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors shrink-0"
        aria-label={`${total} pending question${total !== 1 ? "s" : ""}`}
      >
        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
        <span>{total} pending</span>
        <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
          {total > 9 ? "9+" : total}
        </span>
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-xl flex flex-col p-0">
          <SheetHeader className="px-5 py-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-base flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-amber-500" />
                Decision Queue
              </SheetTitle>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {currentIdx + 1} / {total}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 hover:bg-accent transition-colors"
                  aria-label="Close"
                >
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1 bg-muted rounded-full mt-2">
              <div
                className="h-1 bg-amber-400 rounded-full transition-all duration-300"
                style={{ width: `${((currentIdx + 1) / total) * 100}%` }}
              />
            </div>
          </SheetHeader>

          {current && (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
              {/* Issue header */}
              <div className="px-5 py-3 border-b border-border shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      {current.identifier && (
                        <span className="text-xs font-mono text-muted-foreground shrink-0">
                          {current.identifier}
                        </span>
                      )}
                      <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${STATUS_COLOR[current.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {STATUS_LABEL[current.status] ?? current.status}
                      </span>
                      {current.tasksUnblocked > 0 && (
                        <span className="text-[10px] text-muted-foreground">
                          unlocks {current.tasksUnblocked} task{current.tasksUnblocked !== 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-medium text-foreground leading-snug">
                      {current.title}
                    </h3>
                  </div>
                  <Link
                    to={`/issues/${current.identifier ?? current.id}`}
                    className="shrink-0 p-1 rounded hover:bg-accent transition-colors"
                    title="Open issue"
                    onClick={() => setOpen(false)}
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </div>
              </div>

              {/* Question comment */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                <div className="rounded-md bg-muted/40 border border-border p-4">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <div className="h-5 w-5 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                      <MessageSquare className="h-2.5 w-2.5 text-primary" />
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {current.questionComment.authorType === "system" ? "System" : "Agent"} ·{" "}
                      {new Date(current.questionComment.createdAt).toLocaleDateString("es-ES", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <MarkdownBody className="text-sm" softBreaks>
                    {current.questionComment.body}
                  </MarkdownBody>
                </div>
              </div>

              {/* Reply input */}
              <div className="px-5 py-4 border-t border-border shrink-0 space-y-3">
                <textarea
                  ref={textareaRef}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Tu respuesta… (⌘↵ para enviar)"
                  rows={3}
                  className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-0"
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={goPrev}
                      disabled={currentIdx === 0}
                      className="h-8 w-8 p-0"
                      aria-label="Previous"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={goNext}
                      disabled={currentIdx >= total - 1}
                      className="h-8 w-8 p-0"
                      aria-label="Next"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleSkip}
                      className="text-muted-foreground h-8 gap-1.5"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      Skip
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSubmit}
                      disabled={!reply.trim() || submitMutation.isPending}
                      className="h-8"
                    >
                      {submitMutation.isPending ? "Sending…" : currentIdx < total - 1 ? "Reply & Next" : "Reply & Close"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {total === 0 && (
            <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
              No pending questions
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
