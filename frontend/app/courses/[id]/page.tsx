"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Clock,
  GraduationCap,
  PlayCircle,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { getErrorMessage } from "@/lib/api";
import { courseService } from "@/services/lms";
import type { CourseCatalogDetail } from "@/types";
import { cn, resolveMediaUrl } from "@/lib/utils";

export default function CourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [course, setCourse] = useState<CourseCatalogDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    courseService
      .getCatalogDetail(id)
      .then(setCourse)
      .catch((err) => setError(getErrorMessage(err, "Course not found")))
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
      toast.success("Enrolled! Opening course viewer...");
      router.push(`/student/courses/${id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Enrollment failed"));
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] dark:bg-slate-950">
      <Navbar />
      <main className="mx-auto max-w-6xl w-full px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <Link href="/courses" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to catalog
        </Link>

        {loading ? (
          <div className="grid lg:grid-cols-3 gap-6">
            <Skeleton className="h-72 lg:col-span-2" />
            <Skeleton className="h-72" />
          </div>
        ) : error || !course ? (
          <AlertBanner variant="error" message={error || "Course could not be loaded."} />
        ) : (
          <div className="grid lg:grid-cols-3 gap-6 items-start">
            {/* Main Overview + Curriculum */}
            <div className="lg:col-span-2 space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="indigo">{course.category}</Badge>
                  <Badge variant="outline">{course.difficulty}</Badge>
                  {course.is_enrolled && <Badge variant="success">Enrolled</Badge>}
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {course.title}
                </h1>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {course.description}
                </p>
                <div className="flex flex-wrap gap-5 text-sm text-slate-500 dark:text-slate-400 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4" /> {course.module_count} modules · {course.lesson_count} lessons
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4" /> {course.enrolled_count} enrolled
                  </span>
                </div>
              </div>

              {/* Curriculum Accordion */}
              <Card>
                <CardHeader>
                  <CardTitle>Course Curriculum</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {course.modules.length === 0 ? (
                    <p className="text-sm text-slate-500">Curriculum modules are being prepared.</p>
                  ) : (
                    course.modules.map((mod, idx) => {
                      const isClosed = collapsed[mod.id];
                      return (
                        <div key={mod.id} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setCollapsed((p) => ({ ...p, [mod.id]: !p[mod.id] }))}
                            className="w-full bg-slate-50/80 dark:bg-slate-900/70 px-4 py-3 flex items-center justify-between text-left cursor-pointer"
                          >
                            <div>
                              <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                                Module {idx + 1}: {mod.title}
                              </p>
                              {mod.description && <p className="text-xs text-slate-500">{mod.description}</p>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge variant="outline">{mod.lesson_count} lessons</Badge>
                              <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform", !isClosed && "rotate-180")} />
                            </div>
                          </button>
                          {!isClosed && (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                              {mod.lessons.map((l) => (
                                <li key={l.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {l.has_video ? (
                                      <Video className="h-4 w-4 text-indigo-500 shrink-0" />
                                    ) : (
                                      <BookOpen className="h-4 w-4 text-slate-400 shrink-0" />
                                    )}
                                    <span className="truncate">{l.title}</span>
                                    <Badge variant="indigo" className="text-[10px] hidden sm:inline-flex">{l.topic}</Badge>
                                  </div>
                                  <span className="inline-flex items-center gap-1 text-xs text-slate-400 shrink-0">
                                    <Clock className="h-3.5 w-3.5" /> {l.duration_minutes}m
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Sticky Enroll Card */}
            <div className="lg:sticky lg:top-24 space-y-4">
              <Card className="overflow-hidden shadow-md">
                <div className="h-44 bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-600 flex items-center justify-center">
                  {course.thumbnail_url ? (
                    <img src={resolveMediaUrl(course.thumbnail_url)} alt={course.title} className="h-full w-full object-cover" />
                  ) : (
                    <GraduationCap className="h-16 w-16 text-white/85" />
                  )}
                </div>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 font-bold text-sm dark:bg-indigo-950/60 dark:text-indigo-300">
                      {(course.instructor_name || "I").charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Instructor</p>
                      <p className="text-sm font-semibold">{course.instructor_name || "Instructor"}</p>
                    </div>
                  </div>

                  {course.is_enrolled ? (
                    <Link href={`/student/courses/${course.id}`} className="block">
                      <Button className="w-full" size="lg">
                        <PlayCircle className="h-4 w-4" /> Continue Learning
                      </Button>
                    </Link>
                  ) : user?.role === "instructor" || user?.role === "admin" ? (
                    <Link href={`/instructor/courses/${course.id}`} className="block">
                      <Button className="w-full" size="lg">Manage Course</Button>
                    </Link>
                  ) : (
                    <Button className="w-full" size="lg" onClick={handleEnroll} loading={enrolling}>
                      {user ? "Enroll Now — Free" : "Sign In to Enroll"}
                    </Button>
                  )}

                  <ul className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <li className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-violet-600" /> AI RAG Course Tutor with citations
                    </li>
                    <li className="flex items-center gap-2">
                      <BookOpen className="h-3.5 w-3.5 text-indigo-600" /> Personalized practice quizzes &amp; analytics
                    </li>
                    <li className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-cyan-600" /> Self-paced with saved progress
                    </li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
