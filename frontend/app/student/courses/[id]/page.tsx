"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  ProgressBar,
  RichMessageText,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { chatService, courseService, documentService, lessonService, quizService } from "@/services/lms";
import type { ChatMessage, ChatSession, CourseDetail, Lesson, Quiz } from "@/types";
import { cn, formatBytes, getVideoEmbedUrl } from "@/lib/utils";

export default function StudentCourseViewerPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const initialLessonId = searchParams.get("lesson");

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(initialLessonId);
  const [viewMode, setViewMode] = useState<"lesson" | "quizzes">("lesson");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tutorOpen, setTutorOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);

  // Transcript controls
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});

  // Docked AI Tutor state
  const [chatSession, setChatSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [highlightedSourceKey, setHighlightedSourceKey] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.replace("/login");
  }, [user, authLoading, router]);

  const loadCourse = useCallback(async () => {
    setError(null);
    try {
      const [cData, qData] = await Promise.all([
        courseService.getCourseDetail(id),
        quizService.listByCourse(id),
      ]);
      setCourse(cData);
      setQuizzes(qData);

      const all = cData.modules.flatMap((m) => m.lessons);
      if (all.length > 0) {
        setActiveLessonId((prev) => {
          if (prev && all.some((l) => l.id === prev)) return prev;
          if (cData.last_lesson_id && all.some((l) => l.id === cData.last_lesson_id)) return cData.last_lesson_id;
          return all[0].id;
        });
      }
    } catch (err) {
      setError(getErrorMessage(err, "Unable to open this course. Please verify your enrollment."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!user) return;
    const t = setTimeout(() => {
      void loadCourse();
    }, 0);
    return () => clearTimeout(t);
  }, [user, loadCourse]);

  // Responsive defaults: collapse tutor panel on smaller screens
  useEffect(() => {
    const t = setTimeout(() => {
      if (window.innerWidth < 1280) setTutorOpen(false);
      if (window.innerWidth < 1024) setSidebarOpen(false);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const flatLessons = useMemo(
    () => (course ? course.modules.flatMap((m) => m.lessons) : []),
    [course]
  );
  const activeIdx = flatLessons.findIndex((l) => l.id === activeLessonId);
  const activeLesson: Lesson | null = activeIdx >= 0 ? flatLessons[activeIdx] : null;
  const prevLesson = activeIdx > 0 ? flatLessons[activeIdx - 1] : null;
  const nextLesson = activeIdx >= 0 && activeIdx < flatLessons.length - 1 ? flatLessons[activeIdx + 1] : null;
  const videoEmbed = activeLesson ? getVideoEmbedUrl(activeLesson.video_url) : null;
  const activeModule = useMemo(
    () => course?.modules.find((m) => m.lessons.some((l) => l.id === activeLessonId)) || null,
    [course, activeLessonId]
  );

  const courseIdLoaded = course?.id;
  useEffect(() => {
    if (!activeLessonId || !courseIdLoaded) return;
    lessonService.trackAccess(activeLessonId).catch(() => {});
  }, [activeLessonId, courseIdLoaded]);

  // Lazily initialize course chat session when docked tutor opens
  useEffect(() => {
    if (!tutorOpen || chatSession || !course) return;
    (async () => {
      try {
        const sessions = await chatService.listSessions(course.id);
        if (sessions.length > 0) {
          const full = await chatService.getSession(sessions[0].id);
          setChatSession(full);
          setMessages(full.messages || []);
        } else {
          const created = await chatService.createSession(course.id, `${course.title} Study Tutor`);
          setChatSession(created);
          setMessages([]);
        }
      } catch (err) {
        toast.error(getErrorMessage(err));
      }
    })();
  }, [tutorOpen, chatSession, course]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  const handleToggleComplete = async () => {
    if (!activeLesson) return;
    setMarking(true);
    try {
      const nextState = !activeLesson.is_completed;
      await lessonService.markComplete(activeLesson.id, nextState);
      toast.success(nextState ? "Lesson marked complete" : "Lesson marked incomplete");
      await loadCourse();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMarking(false);
    }
  };

  const handleCompleteAndNext = async () => {
    if (!activeLesson) return;
    if (!activeLesson.is_completed) {
      setMarking(true);
      try {
        await lessonService.markComplete(activeLesson.id, true);
        await loadCourse();
        toast.success("Lesson completed!");
      } catch (err) {
        toast.error(getErrorMessage(err));
      } finally {
        setMarking(false);
      }
    }
    if (nextLesson) {
      setActiveLessonId(nextLesson.id);
      setViewMode("lesson");
    }
  };

  const sendTutorQuestion = async (raw: string) => {
    if (!raw.trim()) return;
    let activeSess = chatSession;
    if (!activeSess && course) {
      try {
        activeSess = await chatService.createSession(course.id, `${course.title} Study Tutor`);
        setChatSession(activeSess);
      } catch (err) {
        toast.error(getErrorMessage(err));
        return;
      }
    }
    if (!activeSess) return;

    const qText = raw.trim();
    setQuestion("");
    setAsking(true);
    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        session_id: activeSess.id,
        role: "user",
        content: qText,
        sources: [],
        ai_provider: "",
        created_at: new Date().toISOString(),
      },
    ]);
    try {
      const reply = await chatService.ask(activeSess.id, qText);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(getErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const handleGeneratePracticeQuiz = async () => {
    if (!course) return;
    setGeneratingQuiz(true);
    try {
      const q = await quizService.generate({
        course_id: course.id,
        lesson_id: activeLesson?.id,
        topic: activeLesson?.topic,
        difficulty: "Medium",
        num_questions: 5,
        is_practice: true,
      });
      toast.success("Practice quiz created!");
      setQuizzes((prev) => [q, ...prev]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const filteredTranscript = useMemo(() => {
    const raw = activeLesson?.transcript || "";
    if (!transcriptQuery.trim()) return raw;
    const q = transcriptQuery.toLowerCase();
    return raw
      .split(/\n+/)
      .filter((line) => line.toLowerCase().includes(q))
      .join("\n\n");
  }, [activeLesson?.transcript, transcriptQuery]);

  const quickPrompts = activeLesson
    ? [
        `Summarize "${activeLesson.title}" in 3 bullet points`,
        `Explain ${activeLesson.topic} simply with an example`,
        `What are common mistakes in ${activeLesson.topic}?`,
      ]
    : ["Summarize what this course covers", "What should I focus on first?"];

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-slate-950 p-6 space-y-4">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Skeleton className="h-[75vh] lg:col-span-3" />
          <Skeleton className="h-[75vh] lg:col-span-6" />
          <Skeleton className="h-[75vh] lg:col-span-3" />
        </div>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-slate-950 flex items-center justify-center p-6">
        <Card className="max-w-lg w-full">
          <CardContent className="p-8 space-y-4 text-center">
            <AlertBanner variant="error" message={error || "Course not found."} />
            <div className="flex justify-center gap-3">
              <Link href="/student/courses"><Button variant="outline">Back to My Courses</Button></Link>
              <Link href="/courses"><Button>Browse Catalog</Button></Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#F7F8FA] dark:bg-slate-950 overflow-hidden">
      {/* Sticky Theater Header */}
      <header className="h-14 shrink-0 border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 px-3 sm:px-4 flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link
            href="/student/courses"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
            title="Back to My Courses"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white shrink-0 cursor-pointer"
            title={sidebarOpen ? "Collapse curriculum" : "Expand curriculum"}
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {course.title}
            </h1>
            {activeLesson && (
              <p className="truncate text-[11px] text-slate-500 hidden sm:block">
                {activeModule ? `${activeModule.title} · ` : ""}
                {activeLesson.title}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Course Progress Pill */}
          <div className="hidden md:flex items-center gap-2.5 rounded-full bg-slate-100/90 dark:bg-slate-800 px-3 py-1">
            <div className="w-20">
              <ProgressBar value={course.progress_percentage} barClassName="from-indigo-600 to-cyan-500" />
            </div>
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {Math.round(course.progress_percentage)}%
            </span>
          </div>

          {/* View Mode Toggle */}
          <div className="hidden sm:flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("lesson")}
              className={cn(
                "px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer",
                viewMode === "lesson"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              )}
            >
              Lesson
            </button>
            <button
              type="button"
              onClick={() => setViewMode("quizzes")}
              className={cn(
                "px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer",
                viewMode === "quizzes"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
              )}
            >
              Quizzes ({quizzes.length})
            </button>
          </div>

          {/* AI Tutor Dock Toggle */}
          <Button
            size="sm"
            variant={tutorOpen ? "accent" : "outline"}
            onClick={() => setTutorOpen((v) => !v)}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AI Tutor</span>
          </Button>
        </div>
      </header>

      {/* Main 3-Pane Split Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* LEFT: Collapsible Curriculum Sidebar */}
        {sidebarOpen && (
          <>
            <div
              className="fixed inset-0 top-14 bg-slate-950/40 z-20 lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="fixed lg:static inset-y-0 top-14 lg:top-0 left-0 z-20 w-72 xl:w-80 shrink-0 border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 flex flex-col">
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Curriculum
                  </span>
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {flatLessons.filter((l) => l.is_completed).length}/{flatLessons.length} done
                  </span>
                </div>
                <ProgressBar value={course.progress_percentage} barClassName="from-indigo-600 to-cyan-500" />
                <div className="flex sm:hidden gap-1.5 pt-1">
                  <Button
                    size="sm"
                    variant={viewMode === "lesson" ? "primary" : "outline"}
                    className="flex-1"
                    onClick={() => setViewMode("lesson")}
                  >
                    Lessons
                  </Button>
                  <Button
                    size="sm"
                    variant={viewMode === "quizzes" ? "primary" : "outline"}
                    className="flex-1"
                    onClick={() => {
                      setViewMode("quizzes");
                      setSidebarOpen(false);
                    }}
                  >
                    Quizzes ({quizzes.length})
                  </Button>
                </div>
              </div>

              <nav className="flex-1 overflow-y-auto p-3 space-y-3" aria-label="Course curriculum">
                {course.modules.map((mod, mIdx) => {
                  const isCollapsed = collapsedModules[mod.id];
                  return (
                    <div key={mod.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                        }
                        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Module {mIdx + 1}
                          </p>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {mod.title}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                            {mod.completed_count}/{mod.lesson_count}
                          </span>
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-0.5 pl-1">
                          {mod.lessons.map((l) => {
                            const active = l.id === activeLessonId && viewMode === "lesson";
                            return (
                              <button
                                key={l.id}
                                type="button"
                                onClick={() => {
                                  setActiveLessonId(l.id);
                                  setViewMode("lesson");
                                  if (typeof window !== "undefined" && window.innerWidth < 1024) {
                                    setSidebarOpen(false);
                                  }
                                }}
                                className={cn(
                                  "group w-full flex items-start gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer relative",
                                  active
                                    ? "bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200"
                                    : "text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/50"
                                )}
                              >
                                {active && (
                                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                                )}
                                <div className="mt-0.5 shrink-0">
                                  {l.is_completed ? (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                  ) : active ? (
                                    <PlayCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                                  ) : (
                                    <Circle className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className={cn("text-xs leading-snug", active ? "font-semibold" : "font-medium")}>
                                    {l.title}
                                  </p>
                                  <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                                    <span>{l.topic}</span>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock className="h-2.5 w-2.5" /> {l.duration_minutes}m
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>

              <div className="p-3 border-t border-slate-100 dark:border-slate-800">
                <Link href="/student/tutor" className="block">
                  <Button variant="outline" size="sm" className="w-full justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5 text-violet-600" /> Open Full AI Tutor
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </aside>
          </>
        )}

        {/* CENTER: Lesson Content Theater */}
        <main className="flex-1 overflow-y-auto min-w-0">
          <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
            {viewMode === "quizzes" ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight">Course Quizzes</h2>
                    <p className="text-sm text-slate-500">Test your mastery or generate a targeted AI practice quiz.</p>
                  </div>
                  <Button variant="accent" size="sm" loading={generatingQuiz} onClick={handleGeneratePracticeQuiz}>
                    <Sparkles className="h-3.5 w-3.5" /> Generate Practice Quiz
                  </Button>
                </div>

                {quizzes.length === 0 ? (
                  <EmptyState
                    icon={<FileQuestion className="h-5 w-5" />}
                    title="No quizzes yet"
                    description="Generate an AI practice quiz from the current lesson to reinforce your understanding."
                    action={
                      <Button variant="accent" size="sm" loading={generatingQuiz} onClick={handleGeneratePracticeQuiz}>
                        <Sparkles className="h-3.5 w-3.5" /> Generate First Quiz
                      </Button>
                    }
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {quizzes.map((q) => (
                      <Card key={q.id} className="hover:border-indigo-300 dark:hover:border-indigo-800 transition-colors">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-sm leading-snug">{q.title}</h3>
                            <Badge variant={q.is_practice ? "violet" : "indigo"}>
                              {q.is_practice ? "Practice" : "Official"}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                            <Badge variant="outline">{q.difficulty}</Badge>
                            <span>{q.question_count} questions</span>
                            {q.best_score !== null && q.best_score !== undefined && (
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                Best: {q.best_score}%
                              </span>
                            )}
                          </div>
                          <Link href={`/student/quizzes/${q.id}`} className="block pt-1">
                            <Button size="sm" className="w-full">
                              {q.attempt_count > 0 ? "Retake Quiz" : "Start Quiz"}
                            </Button>
                          </Link>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            ) : !activeLesson ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="No lessons available yet"
                description="Your instructor is still preparing content for this course."
              />
            ) : (
              <>
                {/* Video Theater */}
                {videoEmbed && (
                  <div className="rounded-2xl overflow-hidden bg-slate-950 shadow-lg ring-1 ring-slate-900/10">
                    {videoEmbed.type === "iframe" ? (
                      <div className="aspect-video w-full">
                        <iframe
                          src={videoEmbed.src}
                          title={activeLesson.title}
                          className="h-full w-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    ) : videoEmbed.type === "video" ? (
                      <video controls src={videoEmbed.src} className="w-full max-h-[540px] bg-black" />
                    ) : (
                      <div className="p-6 flex items-center justify-between text-white">
                        <div className="flex items-center gap-3">
                          <PlayCircle className="h-8 w-8 text-cyan-400" />
                          <div>
                            <p className="font-medium text-sm">External Video Lesson</p>
                            <p className="text-xs text-slate-400 truncate max-w-md">{videoEmbed.src}</p>
                          </div>
                        </div>
                        <a href={videoEmbed.src} target="_blank" rel="noreferrer">
                          <Button variant="secondary" size="sm">
                            Open <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {/* Lesson Title & Action Bar */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="indigo">{activeLesson.topic}</Badge>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5" /> {activeLesson.duration_minutes} min
                      </span>
                      <span className="text-xs text-slate-400">
                        Lesson {activeIdx + 1} of {flatLessons.length}
                      </span>
                      {activeLesson.is_completed && (
                        <Badge variant="success">
                          <Check className="h-3 w-3" /> Completed
                        </Badge>
                      )}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {activeLesson.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant={activeLesson.is_completed ? "secondary" : "primary"}
                      size="sm"
                      loading={marking}
                      onClick={handleToggleComplete}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {activeLesson.is_completed ? "Completed" : "Mark Complete"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTutorOpen(true);
                        sendTutorQuestion(`Explain "${activeLesson.title}" simply and give me one practical example.`);
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-violet-600" /> Ask AI
                    </Button>
                  </div>
                </div>

                {/* Notion-Style Readable Notes */}
                <Card>
                  <CardContent className="p-6 sm:p-8 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Lesson Notes
                    </h3>
                    <div className="text-[15px] leading-8 text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-w-[70ch]">
                      {activeLesson.content || "No written notes have been added for this lesson yet."}
                    </div>
                  </CardContent>
                </Card>

                {/* Downloadable Lesson Resources */}
                {activeLesson.resources.length > 0 && (
                  <Card>
                    <CardContent className="p-5 sm:p-6 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Resources &amp; Downloads ({activeLesson.resources.length})
                      </h3>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {activeLesson.resources.map((res) => (
                          <button
                            key={res.id}
                            type="button"
                            onClick={() =>
                              documentService
                                .downloadFile(res.id, res.original_filename)
                                .catch((e) => toast.error(getErrorMessage(e)))
                            }
                            className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-indigo-800 cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-indigo-600 dark:bg-slate-900 dark:border-slate-700">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                                  {res.original_filename}
                                </p>
                                <p className="text-[11px] text-slate-400 uppercase">
                                  {res.file_type} · {formatBytes(res.file_size_bytes)}
                                </p>
                              </div>
                            </div>
                            <Download className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Searchable Collapsible Transcript */}
                {activeLesson.transcript && (
                  <Card>
                    <button
                      type="button"
                      onClick={() => setTranscriptOpen((v) => !v)}
                      className="w-full px-5 sm:px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50/60 dark:hover:bg-slate-800/30 rounded-2xl transition-colors cursor-pointer"
                    >
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Lecture Transcript
                        </h3>
                        <p className="text-xs text-slate-500">
                          Searchable full text used to power AI quizzes &amp; RAG answers
                        </p>
                      </div>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 text-slate-400 transition-transform",
                          transcriptOpen && "rotate-180"
                        )}
                      />
                    </button>
                    {transcriptOpen && (
                      <div className="px-5 sm:px-6 pb-5 pt-1 space-y-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="relative pt-2">
                          <Search className="absolute left-3 top-5 h-3.5 w-3.5 text-slate-400" />
                          <Input
                            value={transcriptQuery}
                            onChange={(e) => setTranscriptQuery(e.target.value)}
                            placeholder="Search transcript..."
                            className="pl-8 h-9 text-xs"
                          />
                        </div>
                        <p className="text-xs leading-7 text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-72 overflow-y-auto pr-1">
                          {filteredTranscript || "No matching transcript lines found."}
                        </p>
                      </div>
                    )}
                  </Card>
                )}

                {/* Previous / Complete & Next Navigation Footer */}
                <div className="grid gap-3 sm:grid-cols-2 pt-2">
                  {prevLesson ? (
                    <button
                      type="button"
                      onClick={() => setActiveLessonId(prevLesson.id)}
                      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-indigo-300 transition-colors dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wider text-slate-400">Previous</p>
                        <p className="text-sm font-medium truncate text-slate-900 dark:text-white">
                          {prevLesson.title}
                        </p>
                      </div>
                    </button>
                  ) : (
                    <div />
                  )}

                  {nextLesson ? (
                    <button
                      type="button"
                      onClick={handleCompleteAndNext}
                      className="flex items-center justify-end gap-3 rounded-2xl bg-indigo-600 p-4 text-right text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wider text-indigo-200">
                          {activeLesson.is_completed ? "Next Lesson" : "Complete & Continue"}
                        </p>
                        <p className="text-sm font-semibold truncate">{nextLesson.title}</p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleToggleComplete}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 p-4 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {activeLesson.is_completed ? "Course Completed!" : "Finish Final Lesson"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </main>

        {/* RIGHT: Docked AI Tutor Split Panel */}
        {tutorOpen && (
          <>
            <div
              className="fixed inset-0 top-14 bg-slate-950/40 z-20 xl:hidden"
              onClick={() => setTutorOpen(false)}
            />
            <aside className="fixed xl:static inset-y-0 top-14 xl:top-0 right-0 z-20 w-[92vw] sm:w-96 xl:w-[380px] shrink-0 border-l border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 flex flex-col">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white shrink-0">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      Course AI Tutor
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      Grounded in course materials
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    href={`/student/tutor?course=${course.id}`}
                    className="text-[11px] font-medium text-indigo-600 hover:underline px-2 dark:text-indigo-400"
                  >
                    Expand
                  </Link>
                  <button
                    type="button"
                    aria-label="Close AI Tutor"
                    onClick={() => setTutorOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-3 space-y-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
                      <Bot className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Ask while you learn
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Every response cites exact lessons and uploaded documents from this course.
                      </p>
                    </div>
                    <div className="w-full space-y-2 pt-1">
                      {quickPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendTutorQuestion(prompt)}
                          className="w-full text-left rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:border-indigo-800 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
                      <div
                        className={cn(
                          "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm",
                          m.role === "user"
                            ? "bg-indigo-600 text-white rounded-br-sm"
                            : "bg-slate-50 border border-slate-200/80 text-slate-800 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-100 rounded-bl-sm"
                        )}
                      >
                        {m.role === "assistant" ? (
                          <RichMessageText
                            text={m.content}
                            onSourceClick={(sIdx) => setHighlightedSourceKey(`${m.id}-${sIdx}`)}
                          />
                        ) : (
                          <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                        )}
                      </div>

                      {m.sources && m.sources.length > 0 && (
                        <div className="w-[92%] space-y-1.5">
                          {m.sources.map((src, sIdx) => {
                            const sKey = `${m.id}-${sIdx}`;
                            return (
                              <button
                                key={sKey}
                                type="button"
                                onClick={() => {
                                  if (src.lesson_id) {
                                    setActiveLessonId(src.lesson_id);
                                    setViewMode("lesson");
                                  }
                                }}
                                className={cn(
                                  "w-full text-left rounded-xl border px-2.5 py-2 text-[11px] transition-colors cursor-pointer",
                                  highlightedSourceKey === sKey
                                    ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60"
                                    : "border-slate-200/80 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/50"
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                                    [{sIdx + 1}] {src.lesson_title || src.filename}
                                  </span>
                                  <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                                    {Math.round(src.score * 100)}%
                                  </span>
                                </div>
                                <p className="text-slate-500 line-clamp-2 mt-0.5">{src.excerpt}</p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}

                {asking && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 px-2">
                    <span className="h-2 w-2 rounded-full bg-violet-500 animate-pulse" />
                    Searching course materials...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendTutorQuestion(question);
                }}
                className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2"
              >
                <div className="flex gap-2">
                  <Input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about this lesson..."
                    disabled={asking}
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="icon" loading={asking} aria-label="Send message">
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="text-[10px] text-slate-400 text-center">
                  AI responses cite verified course content only.
                </p>
              </form>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
