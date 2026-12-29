"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Edit3,
  FileQuestion,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Input,
  Label,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { courseService, documentService, lessonService, moduleService, quizService } from "@/services/lms";
import type {
  CourseDetail,
  DifficultyType,
  DocumentItem,
  Enrollment,
  Lesson,
  Module,
  Quiz,
  QuizDifficulty,
  QuizQuestion,
} from "@/types";
import { cn, formatBytes, formatDate } from "@/lib/utils";

type TabType = "curriculum" | "documents" | "quizzes" | "students" | "settings";

export default function InstructorCourseBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [students, setStudents] = useState<Enrollment[]>([]);
  const [tab, setTab] = useState<TabType>("curriculum");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Confirm dialog state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Module modal
  const [modModalOpen, setModModalOpen] = useState(false);
  const [modTitle, setModTitle] = useState("");
  const [modDesc, setModDesc] = useState("");

  // Lesson modal
  const [lessonModalModuleId, setLessonModalModuleId] = useState<string | null>(null);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [lessonForm, setLessonForm] = useState({
    title: "",
    topic: "",
    content: "",
    video_url: "",
    transcript: "",
    duration_minutes: 15,
  });

  // Upload state with real progress bar + drag-and-drop
  const [uploadLessonId, setUploadLessonId] = useState("");
  const [uploadKind, setUploadKind] = useState<"material" | "transcript">("transcript");
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [dragActive, setDragActive] = useState(false);

  // Quiz Generator & Preview/Editor state
  const [genLessonId, setGenLessonId] = useState("");
  const [genTopic, setGenTopic] = useState("");
  const [genDifficulty, setGenDifficulty] = useState<QuizDifficulty>("Medium");
  const [genCount, setGenCount] = useState(5);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  const [previewQuiz, setPreviewQuiz] = useState<Quiz | null>(null);
  const [editingQ, setEditingQ] = useState<QuizQuestion | null>(null);
  const [qEditForm, setQEditForm] = useState({
    question_text: "",
    options: ["", "", "", ""],
    correct_answer: "",
    explanation: "",
  });
  const [savingQ, setSavingQ] = useState(false);

  // Course settings state
  const [settingsForm, setSettingsForm] = useState({
    title: "",
    description: "",
    category: "",
    difficulty: "Beginner" as DifficultyType,
    is_published: false,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [cData, dData, qData, sData] = await Promise.all([
        courseService.getCourseDetail(id),
        documentService.listByCourse(id),
        quizService.listByCourse(id),
        courseService.listStudents(id),
      ]);
      setCourse(cData);
      setDocs(dData);
      setQuizzes(qData);
      setStudents(sData);
      setError(null);
      setSettingsForm({
        title: cData.title,
        description: cData.description,
        category: cData.category,
        difficulty: cData.difficulty,
        is_published: cData.is_published,
      });
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load course"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  useEffect(() => {
    const activeDocs = docs.filter((d) => d.status === "pending" || d.status === "processing");
    if (activeDocs.length === 0) return;
    const timer = setInterval(() => {
      documentService.listByCourse(id).then(setDocs).catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [docs, id]);

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await moduleService.create(id, { title: modTitle, description: modDesc });
      toast.success("Module added");
      setModTitle("");
      setModDesc("");
      setModModalOpen(false);
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleMoveModule = async (idx: number, dir: -1 | 1) => {
    if (!course) return;
    const list = [...course.modules];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    try {
      await moduleService.reorder(id, list.map((m) => m.id));
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const openNewLesson = (moduleId: string) => {
    setEditingLesson(null);
    setLessonModalModuleId(moduleId);
    setLessonForm({ title: "", topic: "", content: "", video_url: "", transcript: "", duration_minutes: 15 });
  };

  const openEditLesson = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setLessonModalModuleId(lesson.module_id);
    setLessonForm({
      title: lesson.title,
      topic: lesson.topic,
      content: lesson.content,
      video_url: lesson.video_url,
      transcript: lesson.transcript,
      duration_minutes: lesson.duration_minutes,
    });
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingLesson) {
        await lessonService.update(editingLesson.id, lessonForm);
        toast.success("Lesson updated");
      } else if (lessonModalModuleId) {
        await lessonService.create(lessonModalModuleId, lessonForm);
        toast.success("Lesson created");
      }
      setLessonModalModuleId(null);
      setEditingLesson(null);
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleMoveLesson = async (mod: Module, idx: number, dir: -1 | 1) => {
    const list = [...mod.lessons];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    try {
      await lessonService.reorder(mod.id, list.map((l) => l.id));
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const uploadSingleFile = async (file: File) => {
    setUploading(true);
    setUploadPct(5);
    try {
      await documentService.upload({
        courseId: id,
        file,
        lessonId: uploadLessonId || undefined,
        resourceKind: uploadKind,
        onProgress: (pct) => setUploadPct(Math.max(5, pct)),
      });
      setUploadPct(100);
      toast.success("File uploaded! Background RAG ingestion started.");
      setDocs(await documentService.listByCourse(id));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setTimeout(() => {
        setUploading(false);
        setUploadPct(0);
      }, 600);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingQuiz(true);
    try {
      const q = await quizService.generate({
        course_id: id,
        lesson_id: genLessonId || undefined,
        topic: genTopic.trim() || undefined,
        difficulty: genDifficulty,
        num_questions: genCount,
      });
      toast.success(`Generated "${q.title}" (${q.ai_provider})`);
      setQuizzes(await quizService.listByCourse(id));
      setPreviewQuiz(q);
      setGenTopic("");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const openQuizPreview = async (quizId: string) => {
    try {
      const full = await quizService.get(quizId);
      setPreviewQuiz(full);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const startEditQuestion = (q: QuizQuestion) => {
    setEditingQ(q);
    setQEditForm({
      question_text: q.question_text,
      options: [...q.options],
      correct_answer: q.correct_answer || q.options[0] || "",
      explanation: q.explanation || "",
    });
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewQuiz || !editingQ) return;
    setSavingQ(true);
    try {
      await quizService.updateQuestion(previewQuiz.id, editingQ.id, {
        question_text: qEditForm.question_text,
        options: qEditForm.options,
        correct_answer: qEditForm.correct_answer,
        explanation: qEditForm.explanation,
      });
      toast.success("Question updated");
      setEditingQ(null);
      setPreviewQuiz(await quizService.get(previewQuiz.id));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSavingQ(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await courseService.updateCourse(id, settingsForm);
      toast.success("Course settings saved");
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await courseService.uploadThumbnail(id, file);
      toast.success("Thumbnail updated");
      loadAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const allLessons = course?.modules.flatMap((m) => m.lessons) || [];

  return (
    <DashboardShell allowedRoles={["instructor", "admin"]}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link href="/instructor/courses" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to My Courses
            </Link>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight">{course?.title || "Loading course..."}</h1>
              {course && (
                <Badge variant={course.is_published ? "success" : "warning"}>
                  {course.is_published ? "Published" : "Draft"}
                </Badge>
              )}
            </div>
          </div>
          {course && (
            <Button
              variant={course.is_published ? "outline" : "primary"}
              onClick={async () => {
                await courseService.togglePublish(id, !course.is_published);
                toast.success(course.is_published ? "Moved to draft" : "Course published!");
                loadAll();
              }}
            >
              {course.is_published ? "Unpublish" : "Publish Course"}
            </Button>
          )}
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-800">
          {([
            { id: "curriculum", label: "Curriculum", icon: <BookOpen className="h-4 w-4" /> },
            { id: "documents", label: `Materials & RAG (${docs.length})`, icon: <FileText className="h-4 w-4" /> },
            { id: "quizzes", label: `AI Quizzes (${quizzes.length})`, icon: <FileQuestion className="h-4 w-4" /> },
            { id: "students", label: `Students (${students.length})`, icon: <Users className="h-4 w-4" /> },
            { id: "settings", label: "Settings", icon: <Sparkles className="h-4 w-4" /> },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer",
                tab === t.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              )}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {loading || !course ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <>
            {/* CURRICULUM */}
            {tab === "curriculum" && (
              <div className="space-y-4">
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => setModModalOpen(true)}>
                    <Plus className="h-4 w-4" /> Add Module
                  </Button>
                </div>
                {course.modules.length === 0 ? (
                  <Card><CardContent className="p-8 text-center text-sm text-slate-500">No modules yet. Click &quot;Add Module&quot; to organize your course.</CardContent></Card>
                ) : (
                  course.modules.map((mod, mIdx) => (
                    <Card key={mod.id}>
                      <CardHeader className="flex flex-row items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/60 rounded-t-2xl">
                        <div>
                          <CardTitle>Module {mIdx + 1}: {mod.title}</CardTitle>
                          {mod.description && <CardDescription>{mod.description}</CardDescription>}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" aria-label="Move module up" onClick={() => handleMoveModule(mIdx, -1)} disabled={mIdx === 0}><ArrowUp className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" aria-label="Move module down" onClick={() => handleMoveModule(mIdx, 1)} disabled={mIdx === course.modules.length - 1}><ArrowDown className="h-4 w-4" /></Button>
                          <Button variant="outline" size="sm" onClick={() => openNewLesson(mod.id)}><Plus className="h-3.5 w-3.5" /> Lesson</Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete module"
                            className="text-rose-600"
                            onClick={() =>
                              setConfirmState({
                                title: `Delete "${mod.title}"?`,
                                description: "This removes the module and all lessons inside it.",
                                onConfirm: async () => {
                                  await moduleService.delete(mod.id);
                                  toast.success("Module deleted");
                                  setConfirmState(null);
                                  loadAll();
                                },
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 space-y-2">
                        {mod.lessons.length === 0 ? (
                          <p className="text-xs text-slate-400 py-2">No lessons in this module yet.</p>
                        ) : (
                          mod.lessons.map((l, lIdx) => (
                            <div key={l.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                              <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
                                {l.video_url ? <Video className="h-4 w-4 text-indigo-500" /> : <BookOpen className="h-4 w-4 text-slate-400" />}
                                <span className="font-medium text-sm">{l.title}</span>
                                <Badge variant="indigo">{l.topic}</Badge>
                                <span className="text-xs text-slate-400">{l.duration_minutes}m</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <Button variant="ghost" size="icon" aria-label="Move lesson up" onClick={() => handleMoveLesson(mod, lIdx, -1)} disabled={lIdx === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
                                <Button variant="ghost" size="icon" aria-label="Move lesson down" onClick={() => handleMoveLesson(mod, lIdx, 1)} disabled={lIdx === mod.lessons.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
                                <Button variant="outline" size="sm" onClick={() => openEditLesson(l)}>Edit</Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Delete lesson"
                                  className="text-rose-600"
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Delete "${l.title}"?`,
                                      description: "This lesson and its progress records will be removed permanently.",
                                      onConfirm: async () => {
                                        await lessonService.delete(l.id);
                                        toast.success("Lesson deleted");
                                        setConfirmState(null);
                                        loadAll();
                                      },
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            )}

            {/* DOCUMENTS & RAG */}
            {tab === "documents" && (
              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Upload className="h-4 w-4 text-indigo-600" /> Upload Learning Material or Transcript</CardTitle>
                    <CardDescription>Files are stored in Supabase Storage and processed asynchronously into pgvector embeddings.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label>Attach to Lesson (optional)</Label>
                        <Select value={uploadLessonId} onChange={(e) => setUploadLessonId(e.target.value)}>
                          <option value="">Course-level material</option>
                          {allLessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                        </Select>
                      </div>
                      <div>
                        <Label>Resource Type</Label>
                        <Select value={uploadKind} onChange={(e) => setUploadKind(e.target.value as "material" | "transcript")}>
                          <option value="transcript">Lecture Transcript</option>
                          <option value="material">PDF / Study Material</option>
                        </Select>
                      </div>
                    </div>

                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) uploadSingleFile(f);
                      }}
                      className={cn(
                        "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer",
                        dragActive
                          ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                          : "border-slate-200 hover:border-indigo-300 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-950/40"
                      )}
                    >
                      <Upload className="h-7 w-7 text-indigo-500 mb-2" />
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        {uploading ? `Uploading... ${uploadPct}%` : "Drag & drop PDF, TXT, MD, VTT, or SRT here"}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">or click to browse (max 20 MB)</p>
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.txt,.md,.vtt,.srt"
                        disabled={uploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadSingleFile(f);
                          e.target.value = "";
                        }}
                      />
                    </label>

                    {uploading && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs font-medium">
                          <span>Uploading to Supabase Storage</span>
                          <span>{uploadPct}%</span>
                        </div>
                        <ProgressBar value={uploadPct} barClassName="from-indigo-600 to-cyan-500" />
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Uploaded Documents &amp; Processing Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {docs.length === 0 ? (
                      <p className="text-sm text-slate-500">No documents uploaded yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-800">
                              <th className="py-2 pr-3">File</th>
                              <th className="py-2 px-3">Type</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3">Chunks</th>
                              <th className="py-2 px-3">Size</th>
                              <th className="py-2 pl-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {docs.map((d) => (
                              <tr key={d.id}>
                                <td className="py-3 pr-3 font-medium">
                                  {d.original_filename}
                                  {d.error_message && <p className="text-xs text-rose-500">{d.error_message}</p>}
                                </td>
                                <td className="py-3 px-3 uppercase text-xs">{d.file_type} · {d.resource_kind}</td>
                                <td className="py-3 px-3">
                                  <Badge variant={d.status === "completed" ? "success" : d.status === "failed" ? "danger" : "warning"}>
                                    {d.status}
                                  </Badge>
                                </td>
                                <td className="py-3 px-3">{d.chunk_count}</td>
                                <td className="py-3 px-3 text-xs text-slate-500">{formatBytes(d.file_size_bytes)}</td>
                                <td className="py-3 pl-3 text-right space-x-1">
                                  {d.status === "failed" && (
                                    <Button variant="outline" size="sm" onClick={async () => {
                                      await documentService.retry(d.id);
                                      toast.success("Re-queued document processing");
                                      setDocs(await documentService.listByCourse(id));
                                    }}>
                                      <RefreshCw className="h-3.5 w-3.5" /> Retry
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Delete document"
                                    className="text-rose-600"
                                    onClick={() =>
                                      setConfirmState({
                                        title: `Delete "${d.original_filename}"?`,
                                        description: "This removes the file from Supabase Storage and deletes its indexed vector chunks.",
                                        onConfirm: async () => {
                                          await documentService.delete(d.id);
                                          toast.success("Document deleted");
                                          setConfirmState(null);
                                          setDocs(await documentService.listByCourse(id));
                                        },
                                      })
                                    }
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* AI QUIZZES */}
            {tab === "quizzes" && (
              <div className="space-y-6">
                <Card className="border-indigo-200/80 dark:border-indigo-900/60">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-violet-600" /> AI Quiz Generator</CardTitle>
                    <CardDescription>Generate MCQs from lesson content, then preview and edit questions before sharing with students.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleGenerateQuiz} className="grid gap-4 sm:grid-cols-4 items-end">
                      <div>
                        <Label>Source Lesson</Label>
                        <Select value={genLessonId} onChange={(e) => setGenLessonId(e.target.value)}>
                          <option value="">Entire Course</option>
                          {allLessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                        </Select>
                      </div>
                      <div>
                        <Label>Topic Focus</Label>
                        <Input value={genTopic} onChange={(e) => setGenTopic(e.target.value)} placeholder="e.g. Loops" />
                      </div>
                      <div>
                        <Label>Difficulty</Label>
                        <Select value={genDifficulty} onChange={(e) => setGenDifficulty(e.target.value as QuizDifficulty)}>
                          <option value="Easy">Easy</option>
                          <option value="Medium">Medium</option>
                          <option value="Hard">Hard</option>
                        </Select>
                      </div>
                      <div>
                        <Label>Questions (1–20)</Label>
                        <Input type="number" min={1} max={20} value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} />
                      </div>
                      <div className="sm:col-span-4 flex justify-end">
                        <Button type="submit" variant="accent" loading={generatingQuiz}>
                          <Sparkles className="h-4 w-4" /> Generate &amp; Preview Quiz
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>

                <div className="grid gap-4 md:grid-cols-2">
                  {quizzes.length === 0 ? (
                    <Card className="md:col-span-2"><CardContent className="p-8 text-center text-sm text-slate-500">No quizzes generated yet.</CardContent></Card>
                  ) : (
                    quizzes.map((q) => (
                      <Card key={q.id}>
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h4 className="font-semibold text-sm">{q.title}</h4>
                              <p className="text-xs text-slate-500 mt-0.5">{q.question_count} questions · Topic: {q.topic}</p>
                            </div>
                            <Badge variant={q.ai_provider === "gemini" ? "cyan" : "warning"}>{q.ai_provider}</Badge>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-500">
                            <Badge variant="outline">{q.difficulty}</Badge>
                            <span>{q.attempt_count} attempts</span>
                            {q.average_score !== null && q.average_score !== undefined && <span>Avg: {q.average_score}%</span>}
                          </div>
                          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <Button variant="outline" size="sm" onClick={() => openQuizPreview(q.id)}>
                              <Edit3 className="h-3.5 w-3.5" /> Preview &amp; Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-rose-600"
                              onClick={() =>
                                setConfirmState({
                                  title: `Delete "${q.title}"?`,
                                  description: "This removes the quiz and all associated student attempt history.",
                                  onConfirm: async () => {
                                    await quizService.delete(q.id);
                                    toast.success("Quiz deleted");
                                    setConfirmState(null);
                                    setQuizzes(await quizService.listByCourse(id));
                                  },
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* STUDENTS */}
            {tab === "students" && (
              <Card>
                <CardHeader>
                  <CardTitle>Enrolled Students</CardTitle>
                  <CardDescription>Track completion rate and quiz performance per learner.</CardDescription>
                </CardHeader>
                <CardContent>
                  {students.length === 0 ? (
                    <p className="text-sm text-slate-500">No students have enrolled yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-slate-800">
                            <th className="py-2 pr-3">Student</th>
                            <th className="py-2 px-3">Enrolled</th>
                            <th className="py-2 px-3">Progress</th>
                            <th className="py-2 px-3">Lessons</th>
                            <th className="py-2 pl-3">Avg Quiz</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {students.map((s) => (
                            <tr key={s.id}>
                              <td className="py-3 pr-3">
                                <p className="font-medium">{s.student_name}</p>
                                <p className="text-xs text-slate-500">{s.student_email}</p>
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-500">{formatDate(s.enrolled_at)}</td>
                              <td className="py-3 px-3 w-44">
                                <div className="flex items-center gap-2">
                                  <ProgressBar value={s.progress_percentage} />
                                  <span className="text-xs font-medium tabular-nums">{s.progress_percentage}%</span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-xs">{s.completed_lessons}/{s.total_lessons}</td>
                              <td className="py-3 pl-3 font-medium">
                                {s.average_quiz_score !== null && s.average_quiz_score !== undefined ? `${s.average_quiz_score}%` : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* SETTINGS */}
            {tab === "settings" && (
              <div className="grid gap-6 md:grid-cols-3">
                <Card className="md:col-span-2">
                  <CardHeader><CardTitle>Course Details</CardTitle></CardHeader>
                  <CardContent>
                    <form onSubmit={handleSaveSettings} className="space-y-4">
                      <div>
                        <Label>Title</Label>
                        <Input required value={settingsForm.title} onChange={(e) => setSettingsForm({ ...settingsForm, title: e.target.value })} />
                      </div>
                      <div>
                        <Label>Description</Label>
                        <Textarea rows={4} value={settingsForm.description} onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label>Category</Label>
                          <Input value={settingsForm.category} onChange={(e) => setSettingsForm({ ...settingsForm, category: e.target.value })} />
                        </div>
                        <div>
                          <Label>Difficulty</Label>
                          <Select value={settingsForm.difficulty} onChange={(e) => setSettingsForm({ ...settingsForm, difficulty: e.target.value as DifficultyType })}>
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </Select>
                        </div>
                      </div>
                      <Button type="submit" loading={savingSettings}>Save Course Details</Button>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader><CardTitle className="flex items-center gap-2"><ImageIcon className="h-4 w-4 text-indigo-600" /> Thumbnail</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    <Label>Upload Course Cover Image</Label>
                    <Input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={handleThumbnailUpload} />
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add Module Modal */}
      <Modal open={modModalOpen} onClose={() => setModModalOpen(false)} title="Add Module">
        <form onSubmit={handleCreateModule} className="space-y-4">
          <div>
            <Label>Module Title</Label>
            <Input required value={modTitle} onChange={(e) => setModTitle(e.target.value)} placeholder="e.g. Week 1: Core Foundations" />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={2} value={modDesc} onChange={(e) => setModDesc(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModModalOpen(false)}>Cancel</Button>
            <Button type="submit">Add Module</Button>
          </div>
        </form>
      </Modal>

      {/* Add/Edit Lesson Modal */}
      <Modal
        open={Boolean(lessonModalModuleId)}
        onClose={() => setLessonModalModuleId(null)}
        title={editingLesson ? "Edit Lesson" : "Create Lesson"}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveLesson} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label>Lesson Title</Label>
              <Input required value={lessonForm.title} onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })} />
            </div>
            <div>
              <Label>Topic (used for weak-topic analytics)</Label>
              <Input required value={lessonForm.topic} onChange={(e) => setLessonForm({ ...lessonForm, topic: e.target.value })} placeholder="e.g. Loops" />
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label>Video URL (YouTube, Vimeo, or MP4)</Label>
              <Input value={lessonForm.video_url} onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." />
            </div>
            <div>
              <Label>Duration (minutes)</Label>
              <Input type="number" min={1} max={600} value={lessonForm.duration_minutes} onChange={(e) => setLessonForm({ ...lessonForm, duration_minutes: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <Label>Lesson Content / Notes</Label>
            <Textarea rows={4} value={lessonForm.content} onChange={(e) => setLessonForm({ ...lessonForm, content: e.target.value })} />
          </div>
          <div>
            <Label>Lecture Transcript (powers AI Quiz Generator)</Label>
            <Textarea rows={4} value={lessonForm.transcript} onChange={(e) => setLessonForm({ ...lessonForm, transcript: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLessonModalModuleId(null)}>Cancel</Button>
            <Button type="submit">{editingLesson ? "Update Lesson" : "Create Lesson"}</Button>
          </div>
        </form>
      </Modal>

      {/* Quiz Preview & Inline Question Editor Modal */}
      <Modal
        open={Boolean(previewQuiz)}
        onClose={() => {
          setPreviewQuiz(null);
          setEditingQ(null);
        }}
        title={previewQuiz?.title || "Quiz Preview"}
        description={`${previewQuiz?.question_count ?? 0} questions · ${previewQuiz?.difficulty} · ${previewQuiz?.ai_provider}`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          {previewQuiz?.questions?.map((q, idx) => (
            <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              {editingQ?.id === q.id ? (
                <form onSubmit={handleSaveQuestion} className="space-y-3">
                  <div>
                    <Label>Question {idx + 1}</Label>
                    <Textarea
                      rows={2}
                      required
                      value={qEditForm.question_text}
                      onChange={(e) => setQEditForm({ ...qEditForm, question_text: e.target.value })}
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {qEditForm.options.map((opt, oi) => (
                      <div key={oi}>
                        <Label>Option {String.fromCharCode(65 + oi)}</Label>
                        <Input
                          required
                          value={opt}
                          onChange={(e) => {
                            const nextOpts = [...qEditForm.options];
                            nextOpts[oi] = e.target.value;
                            setQEditForm({
                              ...qEditForm,
                              options: nextOpts,
                              correct_answer: qEditForm.correct_answer === opt ? e.target.value : qEditForm.correct_answer,
                            });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <Label>Correct Answer</Label>
                    <Select
                      value={qEditForm.correct_answer}
                      onChange={(e) => setQEditForm({ ...qEditForm, correct_answer: e.target.value })}
                    >
                      {qEditForm.options.map((opt, oi) => (
                        <option key={oi} value={opt}>{opt}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Explanation</Label>
                    <Textarea
                      rows={2}
                      value={qEditForm.explanation}
                      onChange={(e) => setQEditForm({ ...qEditForm, explanation: e.target.value })}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditingQ(null)}>Cancel</Button>
                    <Button type="submit" size="sm" loading={savingQ}>Save Question</Button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium">
                      Q{idx + 1}. {q.question_text}
                    </p>
                    <Button variant="ghost" size="sm" onClick={() => startEditQuestion(q)}>
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </Button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-1.5 text-xs">
                    {q.options.map((opt) => (
                      <div
                        key={opt}
                        className={cn(
                          "rounded-lg px-3 py-1.5 border flex items-center gap-1.5",
                          opt === q.correct_answer
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 font-medium dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400"
                        )}
                      >
                        {opt === q.correct_answer && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{opt}</span>
                      </div>
                    ))}
                  </div>
                  {q.explanation && (
                    <p className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/50 rounded-lg p-2.5">
                      <strong>Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          if (confirmState) await confirmState.onConfirm();
        }}
        title={confirmState?.title || ""}
        description={confirmState?.description || ""}
        confirmLabel="Delete"
      />
    </DashboardShell>
  );
}
