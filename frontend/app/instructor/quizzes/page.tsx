"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { FileQuestion, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Button, Card, CardContent, EmptyState, Skeleton } from "@/components/ui/primitives";
import { quizService } from "@/services/lms";
import type { Quiz } from "@/types";
import { formatDate } from "@/lib/utils";

export default function InstructorQuizzesPage() {
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    quizService.listInstructorAll().then(setQuizzes).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quiz Library</h1>
          <p className="text-sm text-slate-500">All AI-generated quizzes across your courses.</p>
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : quizzes.length === 0 ? (
          <EmptyState icon={<FileQuestion className="h-6 w-6" />} title="No quizzes yet" description="Open a course manager to generate AI quizzes from your lessons." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {quizzes.map((q) => (
              <Card key={q.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm line-clamp-2">{q.title}</h3>
                    <Badge variant={q.ai_provider === "gemini" ? "success" : "warning"}>{q.ai_provider}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="indigo">{q.topic}</Badge>
                    <Badge variant="outline">{q.difficulty}</Badge>
                    <span className="text-slate-500">{q.question_count} Qs</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>{q.attempt_count} attempts • Avg {q.average_score ?? "—"}%</span>
                    <span>{formatDate(q.created_at)}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 w-full"
                    onClick={async () => {
                      if (!confirm("Delete quiz?")) return;
                      await quizService.delete(q.id);
                      toast.success("Quiz deleted");
                      load();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
