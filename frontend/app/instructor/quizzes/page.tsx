"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Edit3, FileQuestion, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { quizService } from "@/services/lms";
import type { Quiz } from "@/types";
import { cn, formatDate } from "@/lib/utils";

export default function InstructorQuizzesPage() {
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Quiz | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Quiz | null>(null);

  const load = () => {
    quizService
      .listInstructorAll()
      .then((list) => {
        setQuizzes(list);
        setError(null);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    quizService
      .listInstructorAll()
      .then((list) => {
        if (active) setQuizzes(list);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quiz Library</h1>
          <p className="text-sm text-slate-500">Preview, review, and manage all AI-generated quizzes across your courses.</p>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : quizzes.length === 0 ? (
          <EmptyState
            icon={<FileQuestion className="h-6 w-6" />}
            title="No quizzes yet"
            description="Open any course manager to generate AI quizzes from your lessons."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {quizzes.map((q) => (
              <Card key={q.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm line-clamp-2">{q.title}</h3>
                    <Badge variant={q.ai_provider === "gemini" ? "cyan" : "warning"}>{q.ai_provider}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="indigo">{q.topic}</Badge>
                    <Badge variant="outline">{q.difficulty}</Badge>
                    <span className="text-slate-500">{q.question_count} Qs</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>{q.attempt_count} attempts · Avg {q.average_score ?? "—"}%</span>
                    <span>{formatDate(q.created_at)}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={async () => {
                        try {
                          setPreview(await quizService.get(q.id));
                        } catch (err) {
                          toast.error(getErrorMessage(err));
                        }
                      }}
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Preview
                    </Button>
                    <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => setDeleteTarget(q)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.title || "Quiz Preview"}
        description={`${preview?.question_count ?? 0} questions · ${preview?.difficulty}`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3">
          {preview?.questions?.map((q, idx) => (
            <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <p className="text-sm font-medium">Q{idx + 1}. {q.question_text}</p>
              <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
                {q.options.map((opt) => (
                  <div
                    key={opt}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 border flex items-center gap-1.5",
                      opt === q.correct_answer
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800 font-medium dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400"
                    )}
                  >
                    {opt === q.correct_answer && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span>{opt}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await quizService.delete(deleteTarget.id);
            toast.success("Quiz deleted");
            setDeleteTarget(null);
            load();
          } catch (err) {
            toast.error(getErrorMessage(err));
          }
        }}
        title={`Delete "${deleteTarget?.title}"?`}
        description="This quiz and all student attempts will be permanently deleted."
        confirmLabel="Delete Quiz"
      />
    </DashboardShell>
  );
}
