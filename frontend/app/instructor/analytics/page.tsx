"use client";

import React, { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, ProgressBar, Select, Skeleton } from "@/components/ui/primitives";
import { analyticsService, courseService } from "@/services/lms";
import type { Course, InstructorCourseAnalytics } from "@/types";

export default function InstructorAnalyticsPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [analytics, setAnalytics] = useState<InstructorCourseAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    courseService
      .listInstructorCourses()
      .then((list) => {
        setCourses(list);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    analyticsService.instructorCourse(selectedId).then(setAnalytics).catch(() => {});
  }, [selectedId]);

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Course Analytics</h1>
            <p className="text-sm text-slate-500">Analyze student progress and identify weak topics needing extra support.</p>
          </div>
          {courses.length > 0 && (
            <div className="w-full sm:w-72">
              <Select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </Select>
            </div>
          )}
        </div>

        {loading ? (
          <Skeleton className="h-72 w-full" />
        ) : !analytics ? (
          <Card><CardContent className="p-8 text-center text-slate-500">Create a course to view analytics.</CardContent></Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-4">
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Enrolled</p><p className="text-2xl font-bold mt-1">{analytics.enrolled_students}</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Avg Completion</p><p className="text-2xl font-bold mt-1">{analytics.average_completion_rate}%</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Avg Quiz Score</p><p className="text-2xl font-bold mt-1">{analytics.average_quiz_score}%</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs text-slate-500">Quiz Attempts</p><p className="text-2xl font-bold mt-1">{analytics.quiz_attempts}</p></CardContent></Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Student Progress Distribution</CardTitle>
                  <CardDescription>Completion vs Quiz Score</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {analytics.student_performance.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">No student data yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.student_performance.map((s) => ({ name: s.student_name.split(" ")[0], Progress: s.progress_percentage, Quiz: s.average_quiz_score }))}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="Progress" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Quiz" fill="#10b981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Class Weak Topics</CardTitle>
                  <CardDescription>Topics where average quiz accuracy is below threshold</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {analytics.weak_topics.length === 0 ? (
                    <p className="text-sm text-slate-500">No weak topics detected yet.</p>
                  ) : (
                    analytics.weak_topics.map((wt) => (
                      <div key={wt.topic} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="font-medium">{wt.topic}</span>
                          <Badge variant="danger">{wt.percentage}% ({wt.correct}/{wt.total})</Badge>
                        </div>
                        <ProgressBar value={wt.percentage} />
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
