"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Bot,
  CheckCircle2,
  Compass,
  FileQuestion,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { getErrorMessage } from "@/lib/api";
import { dashboardService, quizService } from "@/services/lms";
import type { Quiz, StudentDashboard } from "@/types";
import { formatDateTime } from "@/lib/utils";

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<StudentDashboard | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([dashboardService.student(), quizService.listStudentAvailable()])
      .then(([dash, qList]) => {
        setData(dash);
        setQuizzes(qList);
      })
      .catch((err) => setError(getErrorMessage(err, "Failed to load dashboard data")))
      .finally(() => setLoading(false));
  }, []);

  const firstName = user?.full_name?.split(" ")[0] || "Learner";
  const pendingQuizzes = quizzes.filter((q) => q.attempt_count === 0).slice(0, 4);
  const spotlight = data?.continue_learning?.[0] || null;

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-6">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Welcome back, {firstName}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Pick up where you left off, tackle quizzes, or ask your AI Tutor for help.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/student/tutor">
              <Button variant="accent" size="sm">
                <Bot className="h-4 w-4" /> AI Tutor
              </Button>
            </Link>
            <Link href="/courses">
              <Button variant="outline" size="sm">
                <Compass className="h-4 w-4" /> Browse Courses
              </Button>
            </Link>
          </div>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24 w-full" />)}
            </div>
            <Skeleton className="h-44 w-full" />
          </div>
        ) : (
          <>
            {/* KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Enrolled Courses" value={data?.enrolled_courses ?? 0} icon={<BookOpen className="h-4.5 w-4.5" />} />
              <StatCard label="Lessons Completed" value={`${data?.completed_lessons ?? 0}/${data?.total_lessons ?? 0}`} icon={<CheckCircle2 className="h-4.5 w-4.5" />} />
              <StatCard label="Overall Progress" value={`${data?.overall_progress_percentage ?? 0}%`} icon={<PlayCircle className="h-4.5 w-4.5" />} />
              <StatCard
                label="Avg Quiz Score"
                value={`${data?.average_quiz_score ?? 0}%`}
                sub={`${data?.quizzes_attempted ?? 0} attempts`}
                icon={<Award className="h-4.5 w-4.5" />}
              />
            </div>

            {/* Continue Learning Spotlight */}
            {spotlight && (
              <Card className="overflow-hidden border-indigo-200/70 bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 text-white dark:border-indigo-900">
                <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-2xl">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium">
                      <PlayCircle className="h-3.5 w-3.5" /> Continue Learning
                    </span>
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                      {spotlight.course_title}
                    </h2>
                    <p className="text-sm text-indigo-100">
                      {spotlight.last_lesson_title
                        ? `Up next: ${spotlight.last_lesson_title}`
                        : `${spotlight.completed_lessons} of ${spotlight.total_lessons} lessons completed`}
                    </p>
                    <div className="flex items-center gap-3 pt-1 max-w-sm">
                      <div className="flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cyan-300 transition-all"
                          style={{ width: `${spotlight.progress_percentage}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold tabular-nums">
                        {Math.round(spotlight.progress_percentage)}%
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/student/courses/${spotlight.course_id}${spotlight.last_lesson_id ? `?lesson=${spotlight.last_lesson_id}` : ""}`}
                    className="shrink-0"
                  >
                    <Button size="lg" className="bg-white text-indigo-700 hover:bg-indigo-50 dark:bg-white dark:text-indigo-700">
                      Resume Lesson <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            )}

            {/* Enrolled Courses + Upcoming Quizzes */}
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold tracking-tight">Your Courses</h2>
                  <Link href="/student/courses" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                    View all →
                  </Link>
                </div>
                {!data || data.continue_learning.length === 0 ? (
                  <EmptyState
                    icon={<Compass className="h-5 w-5" />}
                    title="No enrolled courses yet"
                    description="Explore the catalog and enroll in your first course to start tracking progress."
                    action={<Link href="/courses"><Button size="sm">Browse Courses</Button></Link>}
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {data.continue_learning.map((c) => (
                      <Card key={c.course_id} className="flex flex-col hover:border-indigo-300 transition-colors dark:hover:border-indigo-800">
                        <CardContent className="p-5 flex-1 flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="indigo">{c.category}</Badge>
                            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                              {Math.round(c.progress_percentage)}%
                            </span>
                          </div>
                          <h3 className="font-semibold text-sm line-clamp-1">{c.course_title}</h3>
                          <p className="text-xs text-slate-500">
                            {c.completed_lessons}/{c.total_lessons} lessons completed
                          </p>
                          <ProgressBar value={c.progress_percentage} barClassName="from-indigo-600 to-cyan-500" />
                          <Link
                            href={`/student/courses/${c.course_id}${c.last_lesson_id ? `?lesson=${c.last_lesson_id}` : ""}`}
                            className="mt-auto pt-1"
                          >
                            <Button size="sm" variant="outline" className="w-full">
                              Open Course <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              {/* Upcoming / Available Quizzes */}
              <Card className="flex flex-col">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FileQuestion className="h-4 w-4 text-violet-600" /> Upcoming Quizzes
                  </CardTitle>
                  <CardDescription>Unattempted assessments from your courses</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 flex-1">
                  {pendingQuizzes.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      {quizzes.length > 0
                        ? "You're all caught up on available quizzes!"
                        : "Enroll in a course or generate a practice quiz to begin."}
                    </p>
                  ) : (
                    pendingQuizzes.map((q) => (
                      <Link
                        key={q.id}
                        href={`/student/quizzes/${q.id}`}
                        className="block rounded-xl border border-slate-200/80 p-3 hover:border-indigo-300 transition-colors dark:border-slate-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold line-clamp-1">{q.title}</p>
                          <Badge variant="outline" className="text-[10px] shrink-0">{q.difficulty}</Badge>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {q.question_count} questions · {q.topic}
                        </p>
                      </Link>
                    ))
                  )}
                  <Link href="/student/quizzes" className="block pt-2">
                    <Button variant="outline" size="sm" className="w-full">
                      <Sparkles className="h-3.5 w-3.5 text-violet-600" /> Practice Center
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            </div>

            {/* Focus Areas / Recommendations / Recent Activity */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" /> Focus Areas
                  </CardTitle>
                  <CardDescription>Topics below your mastery threshold</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {!data || data.weak_topics.length === 0 ? (
                    <p className="text-xs text-slate-500">Great work — no weak topics detected yet.</p>
                  ) : (
                    <>
                      {data.weak_topics.map((wt) => (
                        <div key={wt.topic} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">{wt.topic}</span>
                            <Badge variant="danger">{wt.percentage}%</Badge>
                          </div>
                          <ProgressBar value={wt.percentage} barClassName="from-rose-500 to-amber-500" />
                        </div>
                      ))}
                      <Link href="/student/quizzes" className="block pt-1">
                        <Button size="sm" variant="outline" className="w-full">
                          <Sparkles className="h-3.5 w-3.5" /> Practice Weak Topics
                        </Button>
                      </Link>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-indigo-600" /> Recommended Lessons
                  </CardTitle>
                  <CardDescription>Tailored from your quiz attempts</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {!data || data.recommended_lessons.length === 0 ? (
                    <p className="text-xs text-slate-500">Attempt quizzes to unlock personalized suggestions.</p>
                  ) : (
                    data.recommended_lessons.map((rec) => (
                      <Link
                        key={rec.lesson_id}
                        href={`/student/courses/${rec.course_id}?lesson=${rec.lesson_id}`}
                        className="block rounded-xl border border-slate-200/80 p-3 hover:border-indigo-300 transition-colors dark:border-slate-800"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold line-clamp-1">{rec.lesson_title}</p>
                          <Badge variant="indigo">{rec.topic}</Badge>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{rec.reason}</p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-indigo-600" /> Recent Activity
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 max-h-64 overflow-y-auto">
                  {!data || data.recent_activity.length === 0 ? (
                    <p className="text-xs text-slate-500">No recent learning activity yet.</p>
                  ) : (
                    data.recent_activity.map((item) => (
                      <div key={item.id} className="border-b border-slate-100 pb-2.5 last:border-0 dark:border-slate-800">
                        <p className="text-xs text-slate-800 dark:text-slate-200">{item.description}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">{formatDateTime(item.created_at)}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-4 sm:p-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {value}
          </p>
          {sub && <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>}
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400 shrink-0">
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}
