"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ProgressBar, Skeleton } from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { quizService } from "@/services/lms";
import type { Quiz, QuizAttemptResult } from "@/types";
import { cn } from "@/lib/utils";

export default function StudentQuizAttemptPage() {
  const { id } = useParams<{ id: string }>();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    quizService
      .get(id)
      .then(setQuiz)
      .catch((err) => toast.error(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [id]);

  const questions = quiz?.questions || [];
  const current = questions[currentIdx];

  const handleSubmit = async () => {
    if (!quiz) return;
    setSubmitting(true);
    try {
      const answers = questions.map((q) => ({
        question_id: q.id,
        selected_answer: selectedMap[q.id] || "",
      }));
      const res = await quizService.submit(quiz.id, answers);
      setResult(res);
      toast.success(`Quiz submitted! Score: ${res.percentage}%`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="max-w-3xl mx-auto space-y-6">
        <Link href="/student/quizzes" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600">
          <ArrowLeft className="h-4 w-4" /> Back to Quizzes
        </Link>

        {loading || !quiz ? (
          <Skeleton className="h-80 w-full" />
        ) : result ? (
          /* Results View */
          <div className="space-y-6">
            <Card className="border-indigo-200 dark:border-indigo-900/60">
              <CardContent className="p-8 text-center space-y-3">
                <Badge variant={result.percentage >= 70 ? "success" : "warning"} className="text-sm px-4 py-1">
                  {result.percentage >= 70 ? "Great Job!" : "Keep Practicing!"}
                </Badge>
                <h1 className="text-3xl font-bold">{result.percentage}%</h1>
                <p className="text-slate-500">
                  You answered <strong>{result.score}</strong> out of <strong>{result.total_questions}</strong> questions correctly on {result.quiz_title}.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <Button variant="outline" onClick={() => { setResult(null); setSelectedMap({}); setCurrentIdx(0); }}>
                    Retake Quiz
                  </Button>
                  <Link href="/student/analytics">
                    <Button>View Topic Analytics</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              {result.results.map((r, idx) => (
                <Card key={r.question_id} className={cn("border-l-4", r.is_correct ? "border-l-emerald-500" : "border-l-rose-500")}>
                  <CardContent className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium text-sm">
                        Q{idx + 1}. {r.question_text}
                      </p>
                      {r.is_correct ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="h-5 w-5 text-rose-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Your answer: <span className={r.is_correct ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>{r.selected_answer || "Not answered"}</span>
                    </p>
                    {!r.is_correct && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        Correct answer: <strong>{r.correct_answer}</strong>
                      </p>
                    )}
                    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
                      <strong>Explanation:</strong> {r.explanation}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : current ? (
          /* One Question at a Time */
          <Card>
            <CardHeader className="space-y-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{quiz.title}</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Question {currentIdx + 1} of {questions.length} • Topic: {current.topic}
                  </p>
                </div>
                <Badge variant={quiz.ai_provider === "gemini" ? "success" : "warning"}>{quiz.ai_provider}</Badge>
              </div>
              <ProgressBar value={((currentIdx + 1) / questions.length) * 100} />
            </CardHeader>
            <CardContent className="p-6 space-y-5">
              <p className="text-base font-medium leading-relaxed">{current.question_text}</p>
              <div className="space-y-2.5">
                {current.options.map((opt) => {
                  const selected = selectedMap[current.id] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedMap((prev) => ({ ...prev, [current.id]: opt }))}
                      className={cn(
                        "w-full rounded-xl border p-4 text-left text-sm transition-all cursor-pointer",
                        selected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-medium dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-500"
                          : "border-slate-200 hover:border-indigo-300 dark:border-slate-800"
                      )}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button variant="outline" disabled={currentIdx === 0} onClick={() => setCurrentIdx((i) => i - 1)}>
                  <ArrowLeft className="h-4 w-4" /> Previous
                </Button>
                <span className="text-xs text-slate-400">
                  {Object.keys(selectedMap).length}/{questions.length} answered
                </span>
                {currentIdx < questions.length - 1 ? (
                  <Button onClick={() => setCurrentIdx((i) => i + 1)}>
                    Next <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button onClick={handleSubmit} loading={submitting}>Submit Quiz</Button>
                )}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-8 text-center text-slate-500">This quiz has no questions.</CardContent></Card>
        )}
      </div>
    </DashboardShell>
  );
}
