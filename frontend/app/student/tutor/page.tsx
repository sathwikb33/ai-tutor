"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  Eraser,
  FileText,
  MessageSquare,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ProgressBar,
  RichMessageText,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { chatService, courseService } from "@/services/lms";
import type { ChatMessage, ChatSession, Course } from "@/types";
import { cn, formatDateTime } from "@/lib/utils";

function TutorWorkspaceInner() {
  const searchParams = useSearchParams();
  const initialCourseId = searchParams.get("course") || "";

  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedSourceKey, setHighlightedSourceKey] = useState<string | null>(null);

  // Confirmation dialogs
  const [clearOpen, setClearOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    courseService
      .listEnrolledCourses()
      .then((list) => {
        setCourses(list);
        if (list.length > 0) {
          const preferred = list.find((c) => c.id === initialCourseId);
          setCourseId(preferred ? preferred.id : list[0].id);
        }
      })
      .catch((err) => setError(getErrorMessage(err, "Failed to load enrolled courses")))
      .finally(() => setLoading(false));
  }, [initialCourseId]);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    chatService
      .listSessions(courseId)
      .then(async (list) => {
        if (!active) return;
        setSessions(list);
        if (list.length > 0) {
          setActiveSessionId(list[0].id);
        } else {
          const created = await chatService.createSession(courseId);
          if (!active) return;
          setSessions([created]);
          setActiveSessionId(created.id);
          setMessages([]);
        }
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [courseId]);

  useEffect(() => {
    if (!activeSessionId) return;
    chatService
      .getSession(activeSessionId)
      .then((s) => setMessages(s.messages || []))
      .catch(() => {});
  }, [activeSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  const activeCourse = courses.find((c) => c.id === courseId) || null;

  const suggestedPrompts = activeCourse
    ? [
        {
          title: "Summarize key concepts",
          prompt: `Summarize the most important concepts covered in ${activeCourse.title}.`,
        },
        {
          title: "Clarify with an example",
          prompt: `Give me a clear, practical example from ${activeCourse.title} materials.`,
        },
        {
          title: "Check my understanding",
          prompt: `What are the top 3 takeaways I should memorize before taking a quiz?`,
        },
        {
          title: "Connect concepts",
          prompt: `How do the different topics in this course build on each other?`,
        },
      ]
    : [];

  const handleNewChat = async () => {
    if (!courseId) return;
    try {
      const s = await chatService.createSession(courseId);
      setSessions((prev) => [s, ...prev]);
      setActiveSessionId(s.id);
      setMessages([]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleConfirmClear = async () => {
    if (!activeSessionId) return;
    try {
      await chatService.clearMessages(activeSessionId);
      setMessages([]);
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId ? { ...s, title: "New Conversation", message_count: 0 } : s))
      );
      toast.success("Conversation cleared");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setClearOpen(false);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteTargetId) return;
    try {
      await chatService.deleteSession(deleteTargetId);
      const updated = sessions.filter((s) => s.id !== deleteTargetId);
      setSessions(updated);
      if (activeSessionId === deleteTargetId) {
        if (updated.length > 0) {
          setActiveSessionId(updated[0].id);
        } else {
          const fresh = await chatService.createSession(courseId);
          setSessions([fresh]);
          setActiveSessionId(fresh.id);
          setMessages([]);
        }
      }
      toast.success("Chat deleted");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleteTargetId(null);
    }
  };

  const sendMessage = async (raw: string) => {
    if (!activeSessionId || !raw.trim() || asking) return;
    const q = raw.trim();
    setInput("");
    setAsking(true);
    const tempId = `u-${crypto.randomUUID()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        session_id: activeSessionId,
        role: "user",
        content: q,
        sources: [],
        ai_provider: "",
        created_at: new Date().toISOString(),
      },
    ]);
    try {
      const reply = await chatService.ask(activeSessionId, q);
      setMessages((prev) => [...prev, reply]);
      chatService.listSessions(courseId).then(setSessions).catch(() => {});
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(getErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error("Unable to copy");
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white shadow-sm shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">AI Course Tutor</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Ask doubts grounded in your indexed course PDFs and lecture transcripts.
            </p>
          </div>
        </div>
        {courses.length > 0 && (
          <div className="w-full sm:w-72">
            <Select
              aria-label="Select course context"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {error && <AlertBanner variant="error" message={error} />}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[520px] lg:col-span-3" />
          <Skeleton className="h-[520px] lg:col-span-9" />
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="Enroll in a course to unlock your AI Tutor"
          description="Your tutor answers questions strictly from the uploaded lessons and transcripts of courses you are enrolled in."
          action={
            <Link href="/courses">
              <Button>Browse Courses</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12 h-[calc(100vh-210px)] min-h-[560px]">
          {/* LEFT: Conversation Rail */}
          <Card className="lg:col-span-4 xl:col-span-3 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <Button variant="accent" size="sm" className="w-full" onClick={handleNewChat}>
                <MessageSquarePlus className="h-4 w-4" /> New Conversation
              </Button>
              {activeCourse && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5 border border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      Active Context
                    </span>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {activeCourse.lesson_count} lessons
                    </Badge>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                    {activeCourse.title}
                  </p>
                  <ProgressBar value={activeCourse.progress_percentage} barClassName="from-indigo-600 to-cyan-500" />
                  <Link
                    href={`/student/courses/${activeCourse.id}`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400 pt-0.5"
                  >
                    Open Lesson Viewer <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              )}
            </div>

            <div className="px-3 pt-3 pb-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                History ({sessions.length})
              </p>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
              {sessions.map((s) => {
                const active = s.id === activeSessionId;
                return (
                  <div
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={cn(
                      "group flex items-start justify-between gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition-colors",
                      active
                        ? "bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200"
                        : "text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/50"
                    )}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <MessageSquare className="h-3.5 w-3.5 mt-0.5 shrink-0 opacity-60" />
                      <div className="min-w-0">
                        <p className={cn("text-xs truncate", active ? "font-semibold" : "font-medium")}>
                          {s.title}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {formatDateTime(s.updated_at)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTargetId(s.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* RIGHT: Main Conversation Canvas */}
          <Card className="lg:col-span-8 xl:col-span-9 flex flex-col overflow-hidden">
            {/* Chat Header */}
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-sm font-semibold truncate text-slate-900 dark:text-white">
                  {activeCourse?.title || "Course Assistant"}
                </span>
                <Badge variant="violet" className="hidden sm:inline-flex">
                  RAG Verified Sources
                </Badge>
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={messages.length === 0}
                onClick={() => setClearOpen(true)}
              >
                <Eraser className="h-3.5 w-3.5" /> Clear
              </Button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center max-w-2xl mx-auto text-center space-y-6">
                  <div className="space-y-2">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 via-violet-50 to-cyan-50 ring-1 ring-inset ring-indigo-200/70 dark:from-indigo-950/60 dark:to-cyan-950/40 dark:ring-indigo-800/60">
                      <Bot className="h-7 w-7 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                      How can I help with {activeCourse?.title}?
                    </h2>
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                      Ask specific questions about lectures, formulas, or PDFs. Every answer includes cited excerpts with direct lesson links.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 w-full text-left">
                    {suggestedPrompts.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => sendMessage(item.prompt)}
                        className="group rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-indigo-800 cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
                          {item.title}
                          <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {item.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "flex gap-3 max-w-3xl",
                      m.role === "user" ? "ml-auto justify-end" : "mr-auto justify-start"
                    )}
                  >
                    {m.role === "assistant" && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white mt-0.5">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}

                    <div className={cn("space-y-2 min-w-0", m.role === "user" ? "items-end flex flex-col" : "flex-1")}>
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-3 text-sm",
                          m.role === "user"
                            ? "bg-indigo-600 text-white rounded-tr-sm max-w-[90%]"
                            : "border border-slate-200/80 bg-slate-50/60 text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100 rounded-tl-sm"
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

                      {m.role === "assistant" && (
                        <div className="flex items-center gap-2 px-1">
                          {m.ai_provider === "mock" ? (
                            <Badge variant="warning" className="text-[10px]">Mock AI Mode</Badge>
                          ) : m.ai_provider === "gemini" ? (
                            <Badge variant="cyan" className="text-[10px]">Gemini</Badge>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleCopy(m.id, m.content)}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {/* Cited Source Cards */}
                      {m.sources && m.sources.length > 0 && (
                        <div className="grid gap-2 sm:grid-cols-2 pt-1">
                          {m.sources.map((src, idx) => {
                            const sKey = `${m.id}-${idx}`;
                            const active = highlightedSourceKey === sKey;
                            return (
                              <div
                                key={sKey}
                                className={cn(
                                  "rounded-xl border p-3 text-xs transition-colors",
                                  active
                                    ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50"
                                    : "border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950/40"
                                )}
                              >
                                <div className="flex items-start justify-between gap-2 mb-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <FileText className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      [{idx + 1}] {src.lesson_title || src.filename}
                                    </span>
                                  </div>
                                  <Badge variant="indigo" className="text-[10px] px-1.5 py-0 shrink-0">
                                    {Math.round(src.score * 100)}%
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                                  {src.excerpt}
                                </p>
                                {src.lesson_id && (
                                  <Link
                                    href={`/student/courses/${courseId}?lesson=${src.lesson_id}`}
                                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                                  >
                                    Open lesson <ArrowRight className="h-3 w-3" />
                                  </Link>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}

              {asking && (
                <div className="flex items-center gap-3 max-w-3xl">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white">
                    <Sparkles className="h-4 w-4 animate-pulse" />
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                    Searching indexed materials and composing a cited response...
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="border-t border-slate-100 dark:border-slate-800 p-3 sm:p-4 bg-white dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 pl-4 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask a question about your course materials..."
                  disabled={asking}
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
                />
                <Button type="submit" variant="accent" size="sm" loading={asking} disabled={!input.trim()}>
                  Send <Send className="h-3.5 w-3.5" />
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400 text-center">
                Press Enter to send · Answers are grounded in your course materials and cite exact sources.
              </p>
            </form>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={handleConfirmClear}
        title="Clear conversation?"
        description="This permanently removes all messages in the current chat session."
        confirmLabel="Clear messages"
      />
      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={handleConfirmDeleteSession}
        title="Delete chat session?"
        description="This chat thread and its cited message history will be permanently deleted."
        confirmLabel="Delete chat"
      />
    </div>
  );
}

export default function StudentAITutorPage() {
  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
        <TutorWorkspaceInner />
      </Suspense>
    </DashboardShell>
  );
}
