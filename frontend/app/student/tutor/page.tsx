"use client";

import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bot, Eraser, MessageSquarePlus, Send, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/api";
import { chatService, courseService } from "@/services/lms";
import type { ChatMessage, ChatSession, Course } from "@/types";
import { cn } from "@/lib/utils";

export default function StudentAITutorPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState("");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [asking, setAsking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    courseService.listEnrolledCourses().then((list) => {
      setCourses(list);
      if (list.length > 0) setCourseId(list[0].id);
    });
  }, []);

  const loadSessions = async (cId: string) => {
    if (!cId) return;
    const list = await chatService.listSessions(cId);
    setSessions(list);
    if (list.length > 0) {
      setActiveSessionId(list[0].id);
    } else {
      const created = await chatService.createSession(cId);
      setSessions([created]);
      setActiveSessionId(created.id);
    }
  };

  useEffect(() => {
    if (courseId) loadSessions(courseId).catch(() => {});
  }, [courseId]);

  useEffect(() => {
    if (!activeSessionId) return;
    chatService.getSession(activeSessionId).then((s) => setMessages(s.messages || [])).catch(() => {});
  }, [activeSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  const handleNewChat = async () => {
    if (!courseId) return;
    const s = await chatService.createSession(courseId);
    setSessions((prev) => [s, ...prev]);
    setActiveSessionId(s.id);
    setMessages([]);
  };

  const handleClear = async () => {
    if (!activeSessionId) return;
    await chatService.clearMessages(activeSessionId);
    setMessages([]);
    toast.success("Conversation cleared");
  };

  const handleDeleteSession = async (id: string) => {
    await chatService.deleteSession(id);
    const updated = sessions.filter((s) => s.id !== id);
    setSessions(updated);
    if (activeSessionId === id) {
      setActiveSessionId(updated[0]?.id || null);
      if (updated.length === 0) setMessages([]);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSessionId || !input.trim()) return;
    const q = input.trim();
    setInput("");
    setAsking(true);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, session_id: activeSessionId, role: "user", content: q, sources: [], ai_provider: "", created_at: new Date().toISOString() },
    ]);
    try {
      const reply = await chatService.ask(activeSessionId, q);
      setMessages((prev) => [...prev, reply]);
      // Refresh session list so auto-titled conversation updates
      chatService.listSessions(courseId).then(setSessions).catch(() => {});
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  return (
    <DashboardShell allowedRoles={["student", "admin"]}>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Bot className="h-6 w-6 text-indigo-600" /> AI RAG Course Tutor
            </h1>
            <p className="text-sm text-slate-500">Ask questions grounded strictly in your enrolled course materials with cited sources.</p>
          </div>
          {courses.length > 0 && (
            <div className="w-full sm:w-72">
              <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </Select>
            </div>
          )}
        </div>

        {courses.length === 0 ? (
          <Card className="p-10 text-center text-slate-500">Enroll in a course first to chat with its AI Tutor.</Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12 h-[calc(100vh-220px)] min-h-[520px]">
            {/* Sessions Sidebar */}
            <Card className="lg:col-span-3 flex flex-col overflow-hidden">
              <div className="p-3 border-b border-slate-100 dark:border-slate-800">
                <Button size="sm" className="w-full" onClick={handleNewChat}>
                  <MessageSquarePlus className="h-4 w-4" /> New Chat
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={cn(
                      "group flex items-center justify-between gap-1 rounded-xl px-3 py-2 text-sm cursor-pointer",
                      s.id === activeSessionId
                        ? "bg-indigo-50 text-indigo-700 font-medium dark:bg-indigo-950/70 dark:text-indigo-300"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800"
                    )}
                    onClick={() => setActiveSessionId(s.id)}
                  >
                    <span className="truncate flex-1">{s.title}</span>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id); }}
                      className="opacity-0 group-hover:opacity-100 text-rose-500 p-0.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>

            {/* Chat Panel */}
            <Card className="lg:col-span-9 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">Course Assistant</span>
                  <Badge variant="indigo">RAG Grounded</Badge>
                </div>
                <Button variant="ghost" size="sm" onClick={handleClear}>
                  <Eraser className="h-3.5 w-3.5" /> Clear
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {messages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-400">
                    <Bot className="h-10 w-10 text-indigo-400 mb-3" />
                    <p className="font-medium text-slate-600 dark:text-slate-300">Ask anything from your course lectures!</p>
                    <p className="text-xs mt-1 max-w-md">
                      Every answer searches indexed course PDFs &amp; transcripts first and cites exact source lessons.
                    </p>
                  </div>
                )}
                {messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                    <div className={cn(
                      "max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap shadow-sm",
                      m.role === "user"
                        ? "bg-indigo-600 text-white rounded-tr-sm"
                        : "border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 rounded-tl-sm"
                    )}>
                      {m.content}
                      {m.ai_provider === "mock" && (
                        <div className="mt-2">
                          <Badge variant="warning" className="text-[10px]">Mock AI Mode</Badge>
                        </div>
                      )}
                      {m.sources && m.sources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                          <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">Cited Course Sources:</p>
                          {m.sources.map((src, idx) => (
                            <div key={idx} className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                [{idx + 1}] {src.lesson_title || src.filename}
                              </span>{" "}
                              <span className="text-[10px] text-slate-400">({Math.round(src.score * 100)}% relevance)</span>
                              <p className="mt-0.5 line-clamp-2 text-[11px]">{src.excerpt}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {asking && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-sm text-slate-500 animate-pulse">
                      Searching course materials &amp; generating answer...
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSend} className="border-t border-slate-100 dark:border-slate-800 p-4 flex gap-2">
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask a question about this course..."
                  disabled={asking}
                />
                <Button type="submit" loading={asking}><Send className="h-4 w-4" /></Button>
              </form>
            </Card>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
