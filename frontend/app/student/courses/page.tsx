"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Compass, PlayCircle } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Button, Card, CardContent, EmptyState, ProgressBar, Skeleton } from "@/components/ui/primitives";
import { courseService } from "@/services/lms";
import type { Course } from "@/types";
import { resolveMediaUrl } from "@/lib/utils";

export default function StudentMyCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    courseService.listEnrolledCourses().then(setCourses).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Courses</h1>
            <p className="text-sm text-slate-500">Track progress and resume any enrolled course.</p>
          </div>
          <Link href="/courses"><Button variant="outline"><Compass className="h-4 w-4" /> Explore Catalog</Button></Link>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-64 w-full" />)}
          </div>
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="You are not enrolled in any courses yet"
            description="Browse the catalog to find courses matching your goals."
            action={<Link href="/courses"><Button>Browse Courses</Button></Link>}
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <Card key={c.id} className="overflow-hidden flex flex-col">
                <div className="h-36 bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center relative">
                  {c.thumbnail_url ? (
                    <img src={resolveMediaUrl(c.thumbnail_url)} alt={c.title} className="h-full w-full object-cover" />
                  ) : (
                    <BookOpen className="h-10 w-10 text-white/80" />
                  )}
                  <Badge className="absolute top-3 left-3 bg-white/95 text-slate-800">{c.difficulty}</Badge>
                </div>
                <CardContent className="p-5 flex-1 flex flex-col gap-3">
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">{c.category}</span>
                  <h3 className="font-semibold line-clamp-1">{c.title}</h3>
                  <div className="space-y-1.5 mt-auto">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>{c.lesson_count} lessons</span>
                      <span className="font-semibold text-indigo-600">{c.progress_percentage}% complete</span>
                    </div>
                    <ProgressBar value={c.progress_percentage} />
                  </div>
                  <Link href={`/student/courses/${c.id}${c.last_lesson_id ? `?lesson=${c.last_lesson_id}` : ""}`}>
                    <Button size="sm" className="w-full"><PlayCircle className="h-4 w-4" /> Continue Learning</Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
