"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw, Send, XCircle } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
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
  const [resultFilter, setResultFilter] = useState<"all" | "incorrect" | "correct">("all");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    quizService
      .get(id)
      .then(setQuiz)
      .catch((err) => setError(getErrorMessage(err, "Could not load quiz")))
      .finally(() => setLoading(false));
  }, [id]);

  const questions = quiz?.questions || [];
  const current = questions[currentIdx];
  const answeredCount = Object.values(selectedMap).filter(Boolean).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const handleSelectOption = useCallback((qId: string, opt: string) => {
    setSelectedMap((prev) => ({ ...prev, [qId]: opt }));
  }, []);

  // Keyboard shortcuts: 1-4 select option, Left/Right navigate
  useEffect(() => {
    if (result || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft" && currentIdx > 0) {
        setCurrentIdx((i) => i - 1);
      } else if (e.key === "ArrowRight" && currentIdx < questions.length - 1) {
        setCurrentIdx((i) => i + 1);
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        const opt = current.options[Number(e.key) - 1];
        if (opt) handleSelectOption(current.id, opt);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, current, currentIdx, questions.length, handleSelectOption]);

  const handleSubmit = async () => {
    if (!quiz) return;
    setConfirmOpen(false);
    setSubmitting(true);
    try {
      const answers = questions.map((q) => ({
        question_id: q.id,
        selected_answer: selectedMap[q.id] || "",
      }));
      const res = await quizService.submit(quiz.id, answers);
      setResult(res);
      setResultFilter("all");
      toast.success(`Quiz graded! Score: ${res.percentage}%`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const filteredResults = result
    ? result.results.filter((r) =>
        resultFilter === "all" ? true : resultFilter === "correct" ? r.is_correct : !r.is_correct
      )
    : [];

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/student/quizzes" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Quizzes
          </Link>
          {!result && questions.length > 0 && (
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              Keys: 1–4 to answer · ←/→ to navigate
            </span>
          )}
        </div>

        {error ? (
          <AlertBanner variant="error" message={error} />
        ) : loading || !quiz ? (
          <Skeleton className="h-80 w-full" />
        ) : result ? (
          <div className="space-y-6">
            {/* Results Scorecard */}
            <Card className="overflow-hidden border-indigo-200/80 dark:border-indigo-900/60">
              <div className={cn(
                "h-1.5 w-full",
                result.percentage >= 70
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500"
                  : "bg-gradient-to-r from-amber-500 to-rose-500"
              )} />
              <CardContent className="p-8 text-center space-y-3">
                <Badge variant={result.percentage >= 70 ? "success" : "warning"} className="text-xs px-3 py-1">
                  {result.percentage >= 70 ? "Strong Mastery" : "Needs Review"}
                </Badge>
                <h1 className="text-4xl font-extrabold tracking-tight tabular-nums">{result.percentage}%</h1>
                <p className="text-sm text-slate-500">
                  <strong>{result.score}</strong> of <strong>{result.total_questions}</strong> correct on{" "}
                  <span className="font-medium text-slate-700 dark:text-slate-200">{result.quiz_title}</span>
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-3">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setResult(null);
                      setSelectedMap({});
                      setCurrentIdx(0);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" /> Retake Quiz
                  </Button>
                  <Link href="/student/analytics">
                    <Button>View Topic Analytics</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>

            {/* Filter Tabs */}
            <div className="flex gap-2">
              {(["all", "incorrect", "correct"] as const).map((tab) => (
                <Button
                  key={tab}
                  size="sm"
                  variant={resultFilter === tab ? "primary" : "outline"}
                  className="capitalize"
                  onClick={() => setResultFilter(tab)}
                >
                  {tab === "all"
                    ? `All (${result.results.length})`
                    : tab === "correct"
                    ? `Correct (${result.score})`
                    : `Incorrect (${result.total_questions - result.score})`}
                </Button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredResults.map((r) => (
                <Card
                  key={r.question_id}
                  className={cn("border-l-4", r.is_correct ? "border-l-emerald-500" : "border-l-rose-500")}
                >
                  <CardContent className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium text-sm leading-snug">{r.question_text}</p>
                      {r.is_correct ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="h-5 w-5 text-rose-500 shrink-0" />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                      <p className="text-slate-600 dark:text-slate-400">
                        Your answer:{" "}
                        <span className={r.is_correct ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                          {r.selected_answer || "Not answered"}
                        </span>
                      </p>
                      {!r.is_correct && (
                        <p className="text-emerald-700 dark:text-emerald-400">
                          Correct: <strong>{r.correct_answer}</strong>
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs text-slate-600 leading-relaxed dark:bg-slate-950/60 dark:border-slate-800 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">Explanation:</strong> {r.explanation}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : current ? (
          <div className="space-y-4">
            {/* Numbered Question Navigator */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="font-semibold text-sm sm:text-base truncate">{quiz.title}</h1>
                    <p className="text-xs text-slate-500">
                      {answeredCount} of {questions.length} answered · Topic: {current.topic}
                    </p>
                  </div>
                  <Badge variant={quiz.ai_provider === "gemini" ? "cyan" : "warning"}>
                    {quiz.ai_provider}
                  </Badge>
                </div>
                <ProgressBar value={(answeredCount / questions.length) * 100} barClassName="from-indigo-600 to-cyan-500" />
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((q, idx) => {
                    const isActive = idx === currentIdx;
                    const isAnswered = Boolean(selectedMap[q.id]);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        aria-label={`Go to question ${idx + 1}`}
                        className={cn(
                          "h-8 w-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                          isActive
                            ? "bg-indigo-600 text-white ring-2 ring-indigo-300 dark:ring-indigo-800"
                            : isAnswered
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                            : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                        )}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Active Question Card */}
            <Card>
              <CardHeader className="pb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Question {currentIdx + 1} of {questions.length}
                </span>
                <CardTitle className="text-base sm:text-lg leading-relaxed pt-1">
                  {current.question_text}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6 pt-3 space-y-5">
                <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
                  {current.options.map((opt, idx) => {
                    const selected = selectedMap[current.id] === opt;
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleSelectOption(current.id, opt)}
                        className={cn(
                          "w-full flex items-center gap-3.5 rounded-xl border p-4 text-left text-sm transition-colors cursor-pointer",
                          selected
                            ? "border-indigo-600 bg-indigo-50 text-indigo-950 font-medium dark:bg-indigo-950/60 dark:text-indigo-100 dark:border-indigo-500"
                            : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/40"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
                            selected
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                          )}
                        >
                          {letter}
                        </span>
                        <span className="leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  <Button variant="outline" size="sm" disabled={currentIdx === 0} onClick={() => setCurrentIdx((i) => i - 1)}>
                    <ArrowLeft className="h-4 w-4" /> Previous
                  </Button>
                  <div className="flex gap-2">
                    {currentIdx < questions.length - 1 ? (
                      <Button size="sm" onClick={() => setCurrentIdx((i) => i + 1)}>
                        Next <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button size="sm" loading={submitting} onClick={() => setConfirmOpen(true)}>
                        <Send className="h-3.5 w-3.5" /> Submit Quiz
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <Card><CardContent className="p-8 text-center text-slate-500">This quiz has no questions.</CardContent></Card>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSubmit}
        title="Submit quiz for grading?"
        description={
          unansweredCount > 0
            ? `You have answered ${answeredCount} of ${questions.length} questions (${unansweredCount} unanswered). Unanswered questions will be marked incorrect.`
            : `All ${questions.length} questions are answered. Ready to submit and view detailed explanations?`
        }
        confirmLabel="Submit Quiz"
        variant="primary"
        loading={submitting}
      />
    </DashboardShell>
  );
}
