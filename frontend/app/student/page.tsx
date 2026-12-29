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
  PlayCircle,
  Sparkles,
} from "lucide-react";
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
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
import { dashboardService } from "@/services/lms";
import type { StudentDashboard } from "@/types";
import { formatDateTime } from "@/lib/utils";

export default function StudentDashboardPage() {
  const [data, setData] = useState<StudentDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardService
      .student()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Student Dashboard</h1>
            <p className="text-sm text-slate-500">Pick up where you left off, master weak topics, and ask your AI Tutor.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/student/tutor"><Button variant="outline"><Bot className="h-4 w-4" /> AI Tutor</Button></Link>
            <Link href="/courses"><Button><Compass className="h-4 w-4" /> Browse Courses</Button></Link>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28 w-full" />)}
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Enrolled Courses" value={data?.enrolled_courses ?? 0} icon={<BookOpen className="h-5 w-5" />} />
              <StatCard label="Lessons Completed" value={`${data?.completed_lessons ?? 0}/${data?.total_lessons ?? 0}`} icon={<CheckCircle2 className="h-5 w-5" />} />
              <StatCard label="Overall Progress" value={`${data?.overall_progress_percentage ?? 0}%`} icon={<PlayCircle className="h-5 w-5" />} />
              <StatCard label="Avg Quiz Score" value={`${data?.average_quiz_score ?? 0}%`} sub={`${data?.quizzes_attempted ?? 0} attempts`} icon={<Award className="h-5 w-5" />} />
            </div>

            {/* Continue Learning */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Continue Learning</h2>
                <Link href="/student/courses" className="text-sm font-medium text-indigo-600 hover:underline">My Courses →</Link>
              </div>
              {!data || data.continue_learning.length === 0 ? (
                <EmptyState
                  icon={<Compass className="h-6 w-6" />}
                  title="No enrolled courses yet"
                  description="Explore the catalog and enroll in your first course to start tracking progress."
                  action={<Link href="/courses"><Button>Browse Courses</Button></Link>}
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {data.continue_learning.map((c) => (
                    <Card key={c.course_id} className="flex flex-col">
                      <CardContent className="p-5 flex-1 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <Badge variant="indigo">{c.category}</Badge>
                          <span className="text-xs font-semibold text-indigo-600">{c.progress_percentage}%</span>
                        </div>
                        <h3 className="font-semibold line-clamp-1">{c.course_title}</h3>
                        <p className="text-xs text-slate-500">
                          {c.last_lesson_title ? `Last viewed: ${c.last_lesson_title}` : `${c.completed_lessons}/${c.total_lessons} lessons completed`}
                        </p>
                        <ProgressBar value={c.progress_percentage} />
                        <Link href={`/student/courses/${c.course_id}${c.last_lesson_id ? `?lesson=${c.last_lesson_id}` : ""}`} className="mt-auto pt-2">
                          <Button size="sm" className="w-full">
                            Resume Learning <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Weak Topics */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /> Focus Areas</CardTitle>
                  <CardDescription>Topics below your mastery threshold</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {!data || data.weak_topics.length === 0 ? (
                    <p className="text-sm text-slate-500">Great job! No weak topics detected yet.</p>
                  ) : (
                    <>
                      {data.weak_topics.map((wt) => (
                        <div key={wt.topic} className="space-y-1">
                          <div className="flex justify-between text-sm">
                            <span className="font-medium">{wt.topic}</span>
                            <Badge variant="danger">{wt.percentage}%</Badge>
                          </div>
                          <ProgressBar value={wt.percentage} />
                        </div>
                      ))}
                      <Link href="/student/quizzes" className="block pt-2">
                        <Button size="sm" variant="outline" className="w-full">
                          <Sparkles className="h-3.5 w-3.5" /> Practice Weak Topics
                        </Button>
                      </Link>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Recommended Lessons */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-indigo-600" /> Recommended Lessons</CardTitle>
                  <CardDescription>Personalized from your quiz results</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {!data || data.recommended_lessons.length === 0 ? (
                    <p className="text-sm text-slate-500">Attempt quizzes to unlock personalized recommendations.</p>
                  ) : (
                    data.recommended_lessons.map((rec) => (
                      <Link
                        key={rec.lesson_id}
                        href={`/student/courses/${rec.course_id}?lesson=${rec.lesson_id}`}
                        className="block rounded-xl border border-slate-200 p-3 hover:border-indigo-300 transition-colors dark:border-slate-800"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium line-clamp-1">{rec.lesson_title}</p>
                          <Badge variant="indigo">{rec.topic}</Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{rec.reason}</p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Recent Activity */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Activity className="h-4 w-4 text-indigo-600" /> Recent Activity</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 max-h-72 overflow-y-auto">
                  {!data || data.recent_activity.length === 0 ? (
                    <p className="text-sm text-slate-500">No recent learning activity yet.</p>
                  ) : (
                    data.recent_activity.map((item) => (
                      <div key={item.id} className="border-b border-slate-100 pb-2.5 last:border-0 dark:border-slate-800">
                        <p className="text-sm">{item.description}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{formatDateTime(item.created_at)}</p>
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

function StatCard({ label, value, sub, icon }: { label: string; value: string | number; sub?: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-5 flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1.5 text-2xl font-bold">{value}</p>
          {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}
