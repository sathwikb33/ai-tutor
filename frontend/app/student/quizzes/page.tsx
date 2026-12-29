"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileQuestion, History, Sparkles } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { analyticsService, courseService, quizService } from "@/services/lms";
import type { Course, Quiz, QuizAttemptSummary, QuizDifficulty } from "@/types";
import { formatDateTime } from "@/lib/utils";

export default function StudentQuizzesPage() {
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [history, setHistory] = useState<QuizAttemptSummary[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [courseId, setCourseId] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("Medium");
  const [count, setCount] = useState(5);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    Promise.all([
      quizService.listStudentAvailable(),
      quizService.myHistory(),
      courseService.listEnrolledCourses(),
      analyticsService.student(),
    ])
      .then(([qList, hList, cList, analytics]) => {
        setQuizzes(qList);
        setHistory(hList);
        setCourses(cList);
        if (cList.length > 0) setCourseId(cList[0].id);
        setWeakTopics(analytics.weak_topics.map((wt) => wt.topic));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    setGenerating(true);
    try {
      const q = await quizService.generate({
        course_id: courseId,
        topic: topic.trim() || undefined,
        focus_topics: !topic.trim() && weakTopics.length > 0 ? weakTopics : undefined,
        difficulty,
        num_questions: count,
        is_practice: true,
      });
      toast.success("Practice quiz generated!");
      router.push(`/student/quizzes/${q.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quizzes &amp; Practice</h1>
          <p className="text-sm text-slate-500">Attempt course assessments or generate personalized AI practice quizzes.</p>
        </div>

        {/* Practice Quiz Generator */}
        {courses.length > 0 && (
          <Card className="border-indigo-200/80 dark:border-indigo-900/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-indigo-600" /> Generate Personalized Practice Quiz</CardTitle>
              <CardDescription>
                {weakTopics.length > 0
                  ? `Leave topic blank to target your weak areas automatically: ${weakTopics.join(", ")}`
                  : "Pick a course, optional topic, and difficulty to practice with AI-generated MCQs."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGenerate} className="grid gap-3 sm:grid-cols-4 items-end">
                <div>
                  <Label>Course</Label>
                  <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Topic (optional)</Label>
                  <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={weakTopics[0] || "e.g. Loops"} />
                </div>
                <div>
                  <Label>Difficulty</Label>
                  <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}>
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </Select>
                </div>
                <div className="flex gap-2 items-end">
                  <div className="w-20">
                    <Label>Qs</Label>
                    <Input type="number" min={1} max={15} value={count} onChange={(e) => setCount(Number(e.target.value))} />
                  </div>
                  <Button type="submit" className="flex-1" loading={generating}>Generate</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Available Quizzes */}
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Available Quizzes</h2>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : quizzes.length === 0 ? (
            <EmptyState icon={<FileQuestion className="h-6 w-6" />} title="No quizzes available" description="Enroll in a course or generate a personalized practice quiz above." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {quizzes.map((q) => (
                <Card key={q.id}>
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-sm line-clamp-2">{q.title}</h3>
                      <Badge variant={q.is_practice ? "indigo" : "outline"}>{q.is_practice ? "Practice" : "Official"}</Badge>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge variant="outline">{q.difficulty}</Badge>
                      <span className="text-slate-500">{q.question_count} questions</span>
                      <span className="text-slate-500">Topic: {q.topic}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {q.attempt_count > 0 ? `Attempted ${q.attempt_count}x • Best: ${q.best_score}%` : "Not attempted yet"}
                    </div>
                    <Link href={`/student/quizzes/${q.id}`}>
                      <Button size="sm" className="w-full">{q.attempt_count > 0 ? "Retake Quiz" : "Start Quiz"}</Button>
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Attempt History */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><History className="h-4 w-4 text-indigo-600" /> Quiz History</CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-slate-500">No quiz attempts yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-800">
                      <th className="py-2 pr-3">Quiz</th>
                      <th className="py-2 px-3">Topic</th>
                      <th className="py-2 px-3">Score</th>
                      <th className="py-2 pl-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-3 pr-3 font-medium">{h.quiz_title}</td>
                        <td className="py-3 px-3"><Badge variant="indigo">{h.topic}</Badge></td>
                        <td className="py-3 px-3">
                          <Badge variant={h.percentage >= 70 ? "success" : "danger"}>
                            {h.score}/{h.total_questions} ({h.percentage}%)
                          </Badge>
                        </td>
                        <td className="py-3 pl-3 text-xs text-slate-500">{formatDateTime(h.submitted_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
