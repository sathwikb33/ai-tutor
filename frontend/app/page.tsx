"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  BrainCircuit,
  CheckCircle2,
  FileText,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge, Button, Card, CardContent } from "@/components/ui/primitives";
import { courseService, healthService } from "@/services/lms";
import type { Course, HealthResponse } from "@/types";
import { resolveMediaUrl } from "@/lib/utils";

export default function LandingPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    courseService.browseCatalog().then((data) => setCourses(data.slice(0, 3))).catch(() => {});
    healthService.check().then(setHealth).catch(() => {});
  }, []);

  const features = [
    {
      icon: <BrainCircuit className="h-5 w-5" />,
      title: "AI Quiz Generator",
      desc: "Turn any lecture transcript or lesson into structured, difficulty-calibrated MCQs with instant explanations.",
    },
    {
      icon: <Bot className="h-5 w-5" />,
      title: "RAG Course Tutor",
      desc: "Ask doubts inside any enrolled course and receive grounded answers citing exact lesson materials.",
    },
    {
      icon: <FileText className="h-5 w-5" />,
      title: "Background Ingestion",
      desc: "Upload PDFs and transcripts for async text extraction, chunking, and pgvector embedding indexing.",
    },
    {
      icon: <BarChart3 className="h-5 w-5" />,
      title: "Personalized Analytics",
      desc: "Detect weak topics automatically from quiz attempts and get targeted lesson & practice quiz recommendations.",
    },
    {
      icon: <BookOpen className="h-5 w-5" />,
      title: "Structured Course Builder",
      desc: "Organize courses into reorderable modules and lessons with video embeds, PDF resources, and transcripts.",
    },
    {
      icon: <ShieldCheck className="h-5 w-5" />,
      title: "Multi-Tenant Security",
      desc: "Organization-level data isolation, RBAC, HTTP-only JWT cookies, answer-key protection, and rate limiting.",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-100/70 via-transparent to-transparent dark:from-indigo-950/50" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/80 px-4 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              Powered by FastAPI, pgvector & Google Gemini AI
              {health && (
                <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  ● API Live
                </span>
              )}
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
              Intelligent Learning,{" "}
              <span className="bg-gradient-to-r from-indigo-600 to-blue-600 bg-clip-text text-transparent">
                Built for Mastery
              </span>
            </h1>
            <p className="mt-6 text-lg leading-8 text-slate-600 dark:text-slate-300">
              A complete educational SaaS platform where instructors craft AI-enhanced courses and students learn faster with RAG-grounded tutoring, adaptive quizzes, and real-time analytics.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link href="/register">
                <Button size="lg">
                  Start Learning Free <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/courses">
                <Button variant="outline" size="lg">
                  Explore Course Catalog
                </Button>
              </Link>
            </div>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Strictly separated Next.js & FastAPI</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Cited RAG Answers</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Adaptive Weakness Detection</span>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <Badge variant="indigo">Platform Capabilities</Badge>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Everything instructors & students need in one SaaS platform
          </h2>
          <p className="mt-3 text-slate-600 dark:text-slate-400">
            Designed from the ground up with scalable REST APIs, background workers, vector search, and role-based dashboards.
          </p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} className="hover:border-indigo-300 dark:hover:border-indigo-800 transition-colors">
              <CardContent className="p-6">
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                  {f.icon}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{f.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* AI Assistant Showcase */}
      <section id="ai-assistant" className="border-y border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-2 items-center">
            <div>
              <Badge variant="indigo">RAG-Powered Assistant</Badge>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Answers grounded directly in your course lectures
              </h2>
              <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed">
                Every uploaded PDF and lecture transcript is automatically extracted, split into overlapping chunks, embedded, and indexed per organization and course. When a student asks a question, our retrieval pipeline enforces enrollment permissions first and returns answers with verifiable lesson citations.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 text-indigo-600" /> Zero cross-tenant or unauthorized chunk leakage</li>
                <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 text-indigo-600" /> Inline lesson & document source citations</li>
                <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 text-indigo-600" /> Honest fallback when materials lack context</li>
              </ul>
              <div className="mt-8">
                <Link href="/register">
                  <Button>Try the AI Tutor <ArrowRight className="h-4 w-4" /></Button>
                </Link>
              </div>
            </div>

            <Card className="overflow-hidden border-indigo-200/80 shadow-lg dark:border-indigo-900/60">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-indigo-600" />
                  <span className="text-sm font-semibold">Course AI Tutor — Applied AI & RAG</span>
                </div>
                <Badge variant="success">Verified Context</Badge>
              </div>
              <CardContent className="p-5 space-y-4 bg-slate-50/40 dark:bg-slate-950/40">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-sm text-white">
                    Why do we use overlapping chunks in RAG ingestion?
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 space-y-2.5">
                    <p>
                      Splitting documents into overlapping chunks (around 600–1000 characters) ensures concepts aren&apos;t cut mid-sentence so embeddings preserve context across boundaries <strong>[Source 1]</strong>.
                    </p>
                    <div className="rounded-xl bg-indigo-50/70 p-2.5 text-xs text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300">
                      <span className="font-semibold">Source 1:</span> Document Chunking &amp; Embeddings (rag_embeddings_transcript.txt)
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Course Discovery Section */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <Badge variant="indigo">Course Discovery</Badge>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Popular Published Courses
            </h2>
          </div>
          <Link href="/courses">
            <Button variant="outline" size="sm">View All Courses <ArrowRight className="h-4 w-4" /></Button>
          </Link>
        </div>

        {courses.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center text-slate-500">
              Published courses from the API will appear here. Start the backend &amp; seed demo data to explore.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <Link key={course.id} href={`/courses/${course.id}`} className="group">
                <Card className="h-full overflow-hidden hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-800 transition-all">
                  <div className="h-40 bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-500 flex items-center justify-center relative overflow-hidden">
                    {course.thumbnail_url ? (
                      <img src={resolveMediaUrl(course.thumbnail_url)} alt={course.title} className="h-full w-full object-cover" />
                    ) : (
                      <GraduationCap className="h-14 w-14 text-white/80 group-hover:scale-110 transition-transform" />
                    )}
                    <Badge className="absolute top-3 left-3 bg-white/90 text-slate-800 dark:bg-slate-900/90 dark:text-slate-100">
                      {course.difficulty}
                    </Badge>
                  </div>
                  <CardContent className="p-5 flex flex-col gap-2">
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">{course.category}</span>
                    <h3 className="font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                      {course.title}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{course.description}</p>
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" /> {course.lesson_count} lessons</span>
                      <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {course.enrolled_count} enrolled</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8 w-full">
        <div className="rounded-3xl bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-14 text-center text-white shadow-xl sm:px-12">
          <h2 className="text-3xl font-bold tracking-tight">Ready to transform how you teach or learn?</h2>
          <p className="mx-auto mt-3 max-w-xl text-indigo-100">
            Create an instructor or student account in seconds and experience AI-powered quizzes, RAG chat, and real-time analytics.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link href="/register">
              <Button size="lg" className="bg-white text-indigo-700 hover:bg-indigo-50 from-white to-white">
                Create Free Account
              </Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
            <GraduationCap className="h-5 w-5 text-indigo-600" />
            LuminaLMS
          </div>
          <p>AI-Powered Learning Management System • Next.js + FastAPI + PostgreSQL/pgvector</p>
          <div className="flex gap-4">
            <Link href="/courses" className="hover:text-indigo-600">Catalog</Link>
            <Link href="/login" className="hover:text-indigo-600">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
