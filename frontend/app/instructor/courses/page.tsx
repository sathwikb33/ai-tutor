"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BookOpen, Eye, EyeOff, Plus, Settings, Trash2, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { courseService } from "@/services/lms";
import type { Course, DifficultyType } from "@/types";
import { resolveMediaUrl } from "@/lib/utils";

export default function InstructorCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Computer Science");
  const [difficulty, setDifficulty] = useState<DifficultyType>("Beginner");
  const [isPublished, setIsPublished] = useState(false);

  const load = () => {
    setLoading(true);
    courseService
      .listInstructorCourses()
      .then(setCourses)
      .catch((err) => toast.error(getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await courseService.createCourse({ title, description, category, difficulty, is_published: isPublished });
      toast.success("Course created!");
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePublish = async (course: Course) => {
    try {
      await courseService.togglePublish(course.id, !course.is_published);
      toast.success(course.is_published ? "Course moved to draft" : "Course published!");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleDelete = async (course: Course) => {
    if (!confirm(`Delete "${course.title}"? This removes all modules, lessons, and documents.`)) return;
    try {
      await courseService.deleteCourse(course.id);
      toast.success("Course deleted");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Courses</h1>
            <p className="text-sm text-slate-500">Create, organize, publish, and enhance your courses with AI.</p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Create Course
          </Button>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-64 w-full" />)}
          </div>
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="No courses created yet"
            description="Launch your first course, upload lecture PDFs or transcripts, and generate AI quizzes."
            action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create Course</Button>}
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <Card key={course.id} className="overflow-hidden flex flex-col">
                <div className="h-36 bg-gradient-to-br from-indigo-600 to-blue-600 relative flex items-center justify-center">
                  {course.thumbnail_url ? (
                    <img src={resolveMediaUrl(course.thumbnail_url)} alt={course.title} className="h-full w-full object-cover" />
                  ) : (
                    <BookOpen className="h-10 w-10 text-white/80" />
                  )}
                  <Badge variant={course.is_published ? "success" : "warning"} className="absolute top-3 left-3">
                    {course.is_published ? "Published" : "Draft"}
                  </Badge>
                  <Badge className="absolute top-3 right-3 bg-white/90 text-slate-800">{course.difficulty}</Badge>
                </div>
                <CardContent className="p-5 flex-1 flex flex-col gap-2">
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">{course.category}</span>
                  <h3 className="font-semibold text-slate-900 dark:text-white line-clamp-1">{course.title}</h3>
                  <p className="text-sm text-slate-500 line-clamp-2 flex-1">{course.description}</p>
                  <div className="flex items-center gap-4 text-xs text-slate-500 pt-2">
                    <span>{course.module_count} modules</span>
                    <span>{course.lesson_count} lessons</span>
                    <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {course.enrolled_count}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Link href={`/instructor/courses/${course.id}`} className="flex-1">
                      <Button size="sm" className="w-full"><Settings className="h-3.5 w-3.5" /> Manage</Button>
                    </Link>
                    <Button variant="outline" size="sm" onClick={() => handleTogglePublish(course)} title={course.is_published ? "Unpublish" : "Publish"}>
                      {course.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </Button>
                    <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => handleDelete(course)} title="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Course" description="Start with a draft or publish right away.">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <Label>Course Title</Label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Modern Machine Learning with Python" />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what students will learn..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Category</Label>
              <Input required value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
            <div>
              <Label>Difficulty</Label>
              <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyType)}>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} className="rounded" />
            Publish immediately in student catalog
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={creating}>Create Course</Button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
