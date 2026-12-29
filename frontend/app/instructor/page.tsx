"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BookOpen,
  FileQuestion,
  GraduationCap,
  Plus,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui/primitives";
import { dashboardService } from "@/services/lms";
import type { InstructorDashboard } from "@/types";
import { formatDateTime } from "@/lib/utils";

export default function InstructorDashboardPage() {
  const [data, setData] = useState<InstructorDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardService
      .instructor()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Instructor Dashboard</h1>
            <p className="text-sm text-slate-500">
              Monitor course performance, student progress, and AI assessment activity.
            </p>
          </div>
          <Link href="/instructor/courses">
            <Button>
              <Plus className="h-4 w-4" /> Manage Courses
            </Button>
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total Courses"
                value={data?.total_courses ?? 0}
                sub={`${data?.published_courses ?? 0} published`}
                icon={<BookOpen className="h-5 w-5" />}
              />
              <StatCard
                label="Enrolled Students"
                value={data?.total_students ?? 0}
                sub="Unique learners"
                icon={<Users className="h-5 w-5" />}
              />
              <StatCard
                label="Total Lessons"
                value={data?.total_lessons ?? 0}
                sub={`${data?.total_quizzes ?? 0} AI quizzes`}
                icon={<GraduationCap className="h-5 w-5" />}
              />
              <StatCard
                label="Avg Completion Rate"
                value={`${data?.average_completion_rate ?? 0}%`}
                sub={`Avg quiz: ${data?.average_quiz_score ?? 0}%`}
                icon={<TrendingUp className="h-5 w-5" />}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Course Analytics</CardTitle>
                  <CardDescription>Average completion vs. quiz score across your courses</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {data && data.course_analytics.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.course_analytics.map((c) => ({
                          name: c.title.length > 18 ? `${c.title.slice(0, 18)}…` : c.title,
                          Completion: c.average_completion_rate,
                          QuizScore: c.average_quiz_score,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="Completion" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="QuizScore" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      Create and publish a course to view analytics charts.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-indigo-600" /> Recent Activity
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 max-h-72 overflow-y-auto">
                  {!data || data.recent_activity.length === 0 ? (
                    <p className="text-sm text-slate-400">No recent activity yet.</p>
                  ) : (
                    data.recent_activity.map((item) => (
                      <div key={item.id} className="border-b border-slate-100 pb-2.5 last:border-0 dark:border-slate-800">
                        <p className="text-sm text-slate-800 dark:text-slate-200">{item.description}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{formatDateTime(item.created_at)}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Your Courses</CardTitle>
                  <CardDescription>Click any course to manage modules, lessons, transcripts &amp; AI quizzes</CardDescription>
                </div>
                <Link href="/instructor/courses">
                  <Button variant="outline" size="sm">View All <ArrowRight className="h-3.5 w-3.5" /></Button>
                </Link>
              </CardHeader>
              <CardContent>
                {!data || data.course_analytics.length === 0 ? (
                  <p className="text-sm text-slate-500">You haven&apos;t created any courses yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-800">
                          <th className="py-2.5 pr-4">Course</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Students</th>
                          <th className="py-2.5 px-3">Lessons</th>
                          <th className="py-2.5 px-3">Completion</th>
                          <th className="py-2.5 pl-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.course_analytics.map((c) => (
                          <tr key={c.course_id}>
                            <td className="py-3 pr-4 font-medium">{c.title}</td>
                            <td className="py-3 px-3">
                              <Badge variant={c.is_published ? "success" : "warning"}>
                                {c.is_published ? "Published" : "Draft"}
                              </Badge>
                            </td>
                            <td className="py-3 px-3">{c.enrolled_students}</td>
                            <td className="py-3 px-3">{c.total_lessons}</td>
                            <td className="py-3 px-3">{c.average_completion_rate}%</td>
                            <td className="py-3 pl-3 text-right">
                              <Link href={`/instructor/courses/${c.course_id}`}>
                                <Button variant="ghost" size="sm">Manage</Button>
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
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
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-5 flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{sub}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}
