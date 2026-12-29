"use client";

import React, { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Card, CardContent, EmptyState, ProgressBar, Skeleton } from "@/components/ui/primitives";
import { analyticsService } from "@/services/lms";
import { formatDate } from "@/lib/utils";

export default function InstructorStudentsPage() {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof analyticsService.instructorStudents>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService.instructorStudents().then(setRows).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Students</h1>
          <p className="text-sm text-slate-500">All learners enrolled across your courses and their real-time progress.</p>
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="No enrolled students yet" description="Once students enroll in your published courses, they will appear here." />
        ) : (
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <th className="p-4">Student</th>
                    <th className="p-4">Course</th>
                    <th className="p-4">Enrolled</th>
                    <th className="p-4">Progress</th>
                    <th className="p-4">Avg Quiz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.enrollment_id}>
                      <td className="p-4">
                        <p className="font-medium">{r.student_name}</p>
                        <p className="text-xs text-slate-500">{r.student_email}</p>
                      </td>
                      <td className="p-4">{r.course_title}</td>
                      <td className="p-4 text-xs text-slate-500">{formatDate(r.enrolled_at)}</td>
                      <td className="p-4 w-48">
                        <div className="flex items-center gap-2">
                          <ProgressBar value={r.progress_percentage} />
                          <span className="text-xs font-medium">{r.progress_percentage}%</span>
                        </div>
                      </td>
                      <td className="p-4 font-medium">{r.average_quiz_score !== null ? `${r.average_quiz_score}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardShell>
  );
}
