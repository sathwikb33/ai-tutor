"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Printer, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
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
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
import { analyticsService } from "@/services/lms";
import type { StudentAnalytics } from "@/types";

export default function StudentAnalyticsPage() {
  const [data, setData] = useState<StudentAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService.student().then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Learning Analytics &amp; Report</h1>
            <p className="text-sm text-slate-500">Topic mastery, weak-topic detection, score trends, and recommended lessons.</p>
          </div>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print Report
          </Button>
        </div>

        {loading || !data ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-4">
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Average Quiz Score</p><p className="text-2xl font-bold mt-1">{data.overall_average_score}%</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Quiz Attempts</p><p className="text-2xl font-bold mt-1">{data.total_attempts}</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Questions Answered</p><p className="text-2xl font-bold mt-1">{data.total_correct}/{data.total_questions_answered}</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Weak Topics (&lt;{data.weak_threshold}%)</p><p className="text-2xl font-bold mt-1 text-rose-600">{data.weak_topics.length}</p></CardContent></Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Topic-Wise Mastery</CardTitle>
                  <CardDescription>Accuracy percentage per topic from real quiz attempts</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {data.topics.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">Attempt quizzes to see topic mastery.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.topics}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="topic" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="percentage" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Score Trend</CardTitle>
                  <CardDescription>Quiz score progression over time</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {data.score_trend.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">No attempts yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.score_trend}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="percentage" stroke="#0ea5e9" strokeWidth={2.5} dot={{ r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Topic Breakdown</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {data.topics.length === 0 ? (
                    <p className="text-sm text-slate-500">No topic data available.</p>
                  ) : (
                    data.topics.map((t) => (
                      <div key={t.topic} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{t.topic}</span>
                          <Badge variant={t.is_weak ? "danger" : "success"}>
                            {t.percentage}% ({t.correct}/{t.total})
                          </Badge>
                        </div>
                        <ProgressBar value={t.percentage} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-indigo-600" /> Personalized Recommendations</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {data.recommendations.length === 0 ? (
                    <p className="text-sm text-slate-500">All topics look strong! Explore new courses.</p>
                  ) : (
                    data.recommendations.map((rec) => (
                      <Link
                        key={rec.lesson_id}
                        href={`/student/courses/${rec.course_id}?lesson=${rec.lesson_id}`}
                        className="block rounded-xl border border-slate-200 p-3 hover:border-indigo-300 dark:border-slate-800"
                      >
                        <div className="flex justify-between gap-2">
                          <p className="font-medium text-sm">{rec.lesson_title}</p>
                          <Badge variant="indigo">{rec.topic}</Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">{rec.reason}</p>
                      </Link>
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
