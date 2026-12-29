"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, BookOpen, Clock, GraduationCap, PlayCircle, Users, Video } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Skeleton } from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { getErrorMessage } from "@/lib/api";
import { courseService } from "@/services/lms";
import type { CourseCatalogDetail } from "@/types";
import { resolveMediaUrl } from "@/lib/utils";

export default function CourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [course, setCourse] = useState<CourseCatalogDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    courseService
      .getCatalogDetail(id)
      .then(setCourse)
      .catch((err) => toast.error(getErrorMessage(err, "Course not found")))
      .finally(() => setLoading(false));
  }, [id]);

  const handleEnroll = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    if (user.role === "instructor" || user.role === "admin") {
      router.push(`/instructor/courses/${id}`);
      return;
    }
    setEnrolling(true);
    try {
      await courseService.enroll(id);
      toast.success("Successfully enrolled! Starting course...");
      router.push(`/student/courses/${id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Enrollment failed"));
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />
      <main className="mx-auto max-w-5xl w-full px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <Link href="/courses" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600">
          <ArrowLeft className="h-4 w-4" /> Back to catalog
        </Link>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-56 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : !course ? (
          <Card>
            <CardContent className="p-10 text-center text-slate-500">Course could not be loaded.</CardContent>
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden">
              <div className="grid md:grid-cols-3">
                <div className="md:col-span-2 p-6 sm:p-8 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="indigo">{course.category}</Badge>
                    <Badge variant="outline">{course.difficulty}</Badge>
                    {course.is_enrolled && <Badge variant="success">Enrolled</Badge>}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">{course.title}</h1>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{course.description}</p>
                  <div className="flex flex-wrap gap-5 text-sm text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5"><BookOpen className="h-4 w-4" /> {course.module_count} modules • {course.lesson_count} lessons</span>
                    <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" /> {course.enrolled_count} students</span>
                    <span>Instructor: <strong>{course.instructor_name}</strong></span>
                  </div>
                  <div className="pt-2">
                    {course.is_enrolled ? (
                      <Link href={`/student/courses/${course.id}`}>
                        <Button size="lg"><PlayCircle className="h-4 w-4" /> Continue Learning</Button>
                      </Link>
                    ) : user?.role === "instructor" || user?.role === "admin" ? (
                      <Link href={`/instructor/courses/${course.id}`}>
                        <Button size="lg">Open Course Manager</Button>
                      </Link>
                    ) : (
                      <Button size="lg" onClick={handleEnroll} loading={enrolling}>
                        {user ? "Enroll Now — Free" : "Sign In to Enroll"}
                      </Button>
                    )}
                  </div>
                </div>
                <div className="min-h-48 bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center">
                  {course.thumbnail_url ? (
                    <img src={resolveMediaUrl(course.thumbnail_url)} alt={course.title} className="h-full w-full object-cover" />
                  ) : (
                    <GraduationCap className="h-20 w-20 text-white/80" />
                  )}
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Course Curriculum</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {course.modules.length === 0 ? (
                  <p className="text-sm text-slate-500">Curriculum modules are being prepared.</p>
                ) : (
                  course.modules.map((mod, idx) => (
                    <div key={mod.id} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <div className="bg-slate-50 dark:bg-slate-900/70 px-4 py-3 flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                            Module {idx + 1}: {mod.title}
                          </p>
                          {mod.description && <p className="text-xs text-slate-500">{mod.description}</p>}
                        </div>
                        <Badge variant="outline">{mod.lesson_count} lessons</Badge>
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {mod.lessons.map((l) => (
                          <li key={l.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                            <div className="flex items-center gap-2.5">
                              {l.has_video ? (
                                <Video className="h-4 w-4 text-indigo-500" />
                              ) : (
                                <BookOpen className="h-4 w-4 text-slate-400" />
                              )}
                              <span>{l.title}</span>
                              <Badge variant="indigo" className="text-[10px]">{l.topic}</Badge>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                              <Clock className="h-3.5 w-3.5" /> {l.duration_minutes}m
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
