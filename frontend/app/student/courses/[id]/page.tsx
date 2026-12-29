"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  Send,
  Sparkles,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { chatService, courseService, documentService, lessonService, quizService } from "@/services/lms";
import type { ChatMessage, ChatSession, CourseDetail, Lesson, Quiz } from "@/types";
import { cn, formatBytes, getVideoEmbedUrl } from "@/lib/utils";

export default function StudentCourseViewerPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const initialLessonId = searchParams.get("lesson");

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(initialLessonId);
  const [sideTab, setSideTab] = useState<"lesson" | "quizzes" | "tutor">("lesson");
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);

  // Embedded quick AI Tutor state
  const [chatSession, setChatSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);

  const loadCourse = useCallback(async () => {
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
      toast.error(getErrorMessage(err, "Unable to open course. Are you enrolled?"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  const flatLessons = useMemo(
    () => (course ? course.modules.flatMap((m) => m.lessons) : []),
    [course]
  );

  const activeIdx = flatLessons.findIndex((l) => l.id === activeLessonId);
  const activeLesson: Lesson | null = activeIdx >= 0 ? flatLessons[activeIdx] : null;
  const videoEmbed = activeLesson ? getVideoEmbedUrl(activeLesson.video_url) : null;

  // Record last accessed lesson
  useEffect(() => {
    if (!activeLessonId || !course) return;
    lessonService.trackAccess(activeLessonId).catch(() => {});
  }, [activeLessonId, course?.id]);

  // Initialize chat session when tutor tab opened
  useEffect(() => {
    if (sideTab !== "tutor" || chatSession || !course) return;
    (async () => {
      try {
        const sessions = await chatService.listSessions(course.id);
        if (sessions.length > 0) {
          const full = await chatService.getSession(sessions[0].id);
          setChatSession(full);
          setMessages(full.messages || []);
        } else {
          const created = await chatService.createSession(course.id, `${course.title} Study Chat`);
          setChatSession(created);
          setMessages([]);
        }
      } catch (err) {
        toast.error(getErrorMessage(err));
      }
    })();
  }, [sideTab, chatSession, course]);

  const handleToggleComplete = async () => {
    if (!activeLesson) return;
    setMarking(true);
    try {
      await lessonService.markComplete(activeLesson.id, !activeLesson.is_completed);
      toast.success(activeLesson.is_completed ? "Lesson marked incomplete" : "Lesson completed! 🎉");
      await loadCourse();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMarking(false);
    }
  };

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatSession || !question.trim()) return;
    const qText = question.trim();
    setQuestion("");
    setAsking(true);
    setMessages((prev) => [
      ...prev,
      { id: `temp-${Date.now()}`, session_id: chatSession.id, role: "user", content: qText, sources: [], ai_provider: "", created_at: new Date().toISOString() },
    ]);
    try {
      const reply = await chatService.ask(chatSession.id, qText);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      {loading || !course ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-72" />
          <div className="grid lg:grid-cols-4 gap-6">
            <Skeleton className="h-96 lg:col-span-1" />
            <Skeleton className="h-96 lg:col-span-3" />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <Link href="/student/courses" className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-600">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to My Courses
              </Link>
              <h1 className="text-xl sm:text-2xl font-bold">{course.title}</h1>
            </div>
            <div className="w-full sm:w-64 space-y-1">
              <div className="flex justify-between text-xs font-medium">
                <span>Course Progress</span>
                <span className="text-indigo-600">{course.progress_percentage}%</span>
              </div>
              <ProgressBar value={course.progress_percentage} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            {/* Course Sidebar */}
            <Card className="lg:col-span-4 xl:col-span-3 max-h-[75vh] overflow-y-auto">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Course Content</CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-4">
                {course.modules.map((mod, mIdx) => (
                  <div key={mod.id} className="space-y-1.5">
                    <div className="flex items-center justify-between px-2">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                        M{mIdx + 1}: {mod.title}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        {mod.completed_count}/{mod.lesson_count}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {mod.lessons.map((l) => (
                        <button
                          key={l.id}
                          onClick={() => {
                            setActiveLessonId(l.id);
                            setSideTab("lesson");
                          }}
                          className={cn(
                            "w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer",
                            l.id === activeLessonId && sideTab === "lesson"
                              ? "bg-indigo-50 text-indigo-700 font-medium dark:bg-indigo-950/70 dark:text-indigo-300"
                              : "hover:bg-slate-100 text-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          )}
                        >
                          {l.is_completed ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
                          )}
                          <span className="truncate flex-1">{l.title}</span>
                          <span className="text-[11px] text-slate-400">{l.duration_minutes}m</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Main Viewer Area */}
            <div className="lg:col-span-8 xl:col-span-9 space-y-4">
              {/* View Switch Tabs */}
              <div className="flex gap-2">
                <Button size="sm" variant={sideTab === "lesson" ? "primary" : "outline"} onClick={() => setSideTab("lesson")}>
                  <BookOpen className="h-3.5 w-3.5" /> Lesson Viewer
                </Button>
                <Button size="sm" variant={sideTab === "quizzes" ? "primary" : "outline"} onClick={() => setSideTab("quizzes")}>
                  <FileQuestion className="h-3.5 w-3.5" /> Quizzes ({quizzes.length})
                </Button>
                <Button size="sm" variant={sideTab === "tutor" ? "primary" : "outline"} onClick={() => setSideTab("tutor")}>
                  <Bot className="h-3.5 w-3.5" /> AI RAG Tutor
                </Button>
              </div>

              {sideTab === "lesson" && (
                activeLesson ? (
                  <Card>
                    <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="indigo">{activeLesson.topic}</Badge>
                          <span className="text-xs text-slate-500">{activeLesson.duration_minutes} min</span>
                        </div>
                        <CardTitle className="text-xl">{activeLesson.title}</CardTitle>
                      </div>
                      <Button
                        variant={activeLesson.is_completed ? "secondary" : "primary"}
                        size="sm"
                        loading={marking}
                        onClick={handleToggleComplete}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {activeLesson.is_completed ? "Completed" : "Mark Complete"}
                      </Button>
                    </CardHeader>
                    <CardContent className="p-6 space-y-6">
                      {/* Video Player */}
                      {videoEmbed && (
                        videoEmbed.type === "iframe" ? (
                          <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
                            <iframe
                              src={videoEmbed.src}
                              title={activeLesson.title}
                              className="h-full w-full"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        ) : videoEmbed.type === "video" ? (
                          <video controls src={videoEmbed.src} className="w-full rounded-xl bg-black" />
                        ) : (
                          <a href={videoEmbed.src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:underline">
                            <ExternalLink className="h-4 w-4" /> Open Video Resource
                          </a>
                        )
                      )}

                      {/* Lesson Notes */}
                      <div className="prose prose-slate dark:prose-invert max-w-none">
                        <h3 className="text-base font-semibold mb-2">Lesson Notes</h3>
                        <p className="text-sm leading-7 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                          {activeLesson.content || "No written notes provided for this lesson."}
                        </p>
                      </div>

                      {/* Transcript */}
                      {activeLesson.transcript && (
                        <div className="rounded-xl bg-slate-50 p-4 border border-slate-200/80 dark:bg-slate-950/60 dark:border-slate-800">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Lecture Transcript</h4>
                          <p className="text-xs leading-6 text-slate-600 dark:text-slate-400 whitespace-pre-wrap">{activeLesson.transcript}</p>
                        </div>
                      )}

                      {/* Resources / PDFs */}
                      {activeLesson.resources.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-sm font-semibold">Downloadable Materials</h4>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {activeLesson.resources.map((res) => (
                              <button
                                key={res.id}
                                onClick={() => documentService.downloadFile(res.id, res.original_filename).catch((e) => toast.error(getErrorMessage(e)))}
                                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-300 transition-colors dark:border-slate-800 cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium">{res.original_filename}</p>
                                    <p className="text-[11px] text-slate-400 uppercase">{res.file_type} • {formatBytes(res.file_size_bytes)}</p>
                                  </div>
                                </div>
                                <Download className="h-4 w-4 text-slate-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Prev / Next Navigation */}
                      <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={activeIdx <= 0}
                          onClick={() => setActiveLessonId(flatLessons[activeIdx - 1].id)}
                        >
                          <ArrowLeft className="h-4 w-4" /> Previous
                        </Button>
                        <span className="text-xs text-slate-400">
                          Lesson {activeIdx + 1} of {flatLessons.length}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={activeIdx >= flatLessons.length - 1}
                          onClick={() => setActiveLessonId(flatLessons[activeIdx + 1].id)}
                        >
                          Next <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <Card><CardContent className="p-10 text-center text-slate-500">This course has no lessons yet.</CardContent></Card>
                )
              )}

              {sideTab === "quizzes" && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={async () => {
                        try {
                          const q = await quizService.generate({
                            course_id: course.id,
                            lesson_id: activeLesson?.id,
                            topic: activeLesson?.topic,
                            difficulty: "Medium",
                            num_questions: 5,
                            is_practice: true,
                          });
                          toast.success("Practice quiz ready!");
                          setQuizzes((prev) => [q, ...prev]);
                        } catch (err) {
                          toast.error(getErrorMessage(err));
                        }
                      }}
                    >
                      <Sparkles className="h-4 w-4" /> Generate Practice Quiz
                    </Button>
                  </div>
                  {quizzes.length === 0 ? (
                    <Card><CardContent className="p-8 text-center text-slate-500">No quizzes yet. Generate a practice quiz above!</CardContent></Card>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      {quizzes.map((q) => (
                        <Card key={q.id}>
                          <CardContent className="p-5 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-semibold text-sm">{q.title}</h4>
                              <Badge variant={q.is_practice ? "indigo" : "outline"}>{q.is_practice ? "Practice" : "Quiz"}</Badge>
                            </div>
                            <p className="text-xs text-slate-500">{q.question_count} questions • {q.difficulty} • Best: {q.best_score ?? "—"}%</p>
                            <Link href={`/student/quizzes/${q.id}`}>
                              <Button size="sm" className="w-full">{q.attempt_count > 0 ? "Retake Quiz" : "Start Quiz"}</Button>
                            </Link>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {sideTab === "tutor" && (
                <Card className="flex flex-col h-[540px]">
                  <CardHeader className="border-b border-slate-100 dark:border-slate-800 flex flex-row items-center justify-between py-3">
                    <div className="flex items-center gap-2">
                      <Bot className="h-5 w-5 text-indigo-600" />
                      <CardTitle className="text-sm">Course AI RAG Assistant</CardTitle>
                    </div>
                    <Link href="/student/tutor"><Button variant="ghost" size="sm">Full Workspace →</Button></Link>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-y-auto p-4 space-y-3">
                    {messages.length === 0 && (
                      <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 text-sm p-6">
                        <Bot className="h-8 w-8 mb-2 text-indigo-400" />
                        <p>Ask any question about this course. Answers are grounded strictly in uploaded course materials.</p>
                      </div>
                    )}
                    {messages.map((m) => (
                      <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                        <div className={cn(
                          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap",
                          m.role === "user"
                            ? "bg-indigo-600 text-white rounded-tr-sm"
                            : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 rounded-tl-sm"
                        )}>
                          {m.content}
                          {m.sources && m.sources.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-1">
                              <p className="text-[11px] font-semibold opacity-80">Sources:</p>
                              {m.sources.map((s, idx) => (
                                <p key={idx} className="text-[11px] opacity-80">
                                  [{idx + 1}] {s.lesson_title || s.filename} ({Math.round(s.score * 100)}% match)
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                  <form onSubmit={handleAskTutor} className="border-t border-slate-100 dark:border-slate-800 p-3 flex gap-2">
                    <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask a doubt about this course..." disabled={asking} />
                    <Button type="submit" loading={asking}><Send className="h-4 w-4" /></Button>
                  </form>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
