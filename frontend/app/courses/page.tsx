"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, GraduationCap, Search, Users } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge, Card, CardContent, EmptyState, Input, Select, Skeleton } from "@/components/ui/primitives";
import { courseService } from "@/services/lms";
import type { Course } from "@/types";
import { resolveMediaUrl } from "@/lib/utils";

export default function CourseCatalogPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [difficulty, setDifficulty] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    courseService.getCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      courseService
        .browseCatalog({
          search: search.trim() || undefined,
          category: category !== "All" ? category : undefined,
          difficulty: difficulty !== "All" ? difficulty : undefined,
        })
        .then((data) => {
          if (active) setCourses(data);
        })
        .catch(() => {
          if (active) setError("Could not reach the backend API at http://localhost:8000. Make sure the FastAPI server is running.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, category, difficulty]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />
      <main className="mx-auto max-w-7xl w-full px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Course Catalog</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Browse published courses, preview curricula, and enroll to unlock AI quizzes &amp; RAG tutoring.
          </p>
        </div>

        <Card>
          <CardContent className="p-4 grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search courses by title, topic, or description..."
                className="pl-9"
              />
            </div>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="All">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </Select>
            <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="All">All Levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </Select>
          </CardContent>
        </Card>

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-72 w-full" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6 text-rose-500" />}
            title="Backend API Unreachable"
            description={error}
          />
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="No courses match your filters"
            description="Try adjusting your search keywords or selecting a different category or difficulty."
          />
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <Link key={course.id} href={`/courses/${course.id}`} className="group">
                <Card className="h-full overflow-hidden hover:border-indigo-300 hover:shadow-md transition-all dark:hover:border-indigo-800">
                  <div className="h-40 bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-500 flex items-center justify-center relative">
                    {course.thumbnail_url ? (
                      <img src={resolveMediaUrl(course.thumbnail_url)} alt={course.title} className="h-full w-full object-cover" />
                    ) : (
                      <GraduationCap className="h-12 w-12 text-white/85" />
                    )}
                    <Badge className="absolute top-3 left-3 bg-white/95 text-slate-800">{course.difficulty}</Badge>
                    {course.is_enrolled && (
                      <Badge variant="success" className="absolute top-3 right-3">Enrolled</Badge>
                    )}
                  </div>
                  <CardContent className="p-5 space-y-2">
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">{course.category}</span>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                      {course.title}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{course.description}</p>
                    <p className="text-xs text-slate-400">By {course.instructor_name || "Instructor"}</p>
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" /> {course.lesson_count} lessons</span>
                      <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {course.enrolled_count} students</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
