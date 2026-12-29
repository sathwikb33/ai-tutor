import { api, API_URL, tokenStorage } from "@/lib/api";
import type {
  AIUsageSummary,
  ChatMessage,
  ChatSession,
  Course,
  CourseCatalogDetail,
  CourseDetail,
  DifficultyType,
  DocumentItem,
  Enrollment,
  HealthResponse,
  InstructorCourseAnalytics,
  InstructorDashboard,
  Lesson,
  Module,
  Quiz,
  QuizAttemptResult,
  QuizAttemptSummary,
  QuizDifficulty,
  StudentAnalytics,
  StudentDashboard,
  TokenResponse,
  User,
} from "@/types";

export const healthService = {
  check: () => api.get<HealthResponse>("/health").then((r) => r.data),
};

export const authService = {
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    role: "student" | "instructor";
    organization_name?: string;
    organization_slug?: string;
  }) => api.post<TokenResponse>("/auth/register", payload).then((r) => r.data),
  login: (payload: { email: string; password: string }) =>
    api.post<TokenResponse>("/auth/login", payload).then((r) => r.data),
  logout: () => api.post("/auth/logout").then((r) => r.data),
  me: () => api.get<User>("/auth/me").then((r) => r.data),
  updateProfile: (payload: { full_name?: string; bio?: string; avatar_url?: string }) =>
    api.put<User>("/auth/profile", payload).then((r) => r.data),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    api.post("/auth/change-password", payload).then((r) => r.data),
};

export const courseService = {
  browseCatalog: (params?: { search?: string; category?: string; difficulty?: string }) =>
    api.get<Course[]>("/courses/catalog", { params }).then((r) => r.data),
  getCatalogDetail: (courseId: string) =>
    api.get<CourseCatalogDetail>(`/courses/catalog/${courseId}`).then((r) => r.data),
  getCategories: () => api.get<string[]>("/courses/categories").then((r) => r.data),
  listInstructorCourses: () => api.get<Course[]>("/courses/instructor/mine").then((r) => r.data),
  listEnrolledCourses: () => api.get<Course[]>("/courses/student/enrolled").then((r) => r.data),
  getCourseDetail: (courseId: string) => api.get<CourseDetail>(`/courses/${courseId}`).then((r) => r.data),
  createCourse: (payload: {
    title: string;
    description: string;
    category: string;
    difficulty: DifficultyType;
    is_published?: boolean;
  }) => api.post<Course>("/courses", payload).then((r) => r.data),
  updateCourse: (
    courseId: string,
    payload: Partial<{
      title: string;
      description: string;
      category: string;
      difficulty: DifficultyType;
      is_published: boolean;
    }>
  ) => api.put<Course>(`/courses/${courseId}`, payload).then((r) => r.data),
  togglePublish: (courseId: string, isPublished: boolean) =>
    api.patch<Course>(`/courses/${courseId}/publish`, null, { params: { is_published: isPublished } }).then((r) => r.data),
  deleteCourse: (courseId: string) => api.delete(`/courses/${courseId}`).then((r) => r.data),
  uploadThumbnail: (courseId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return api.post<Course>(`/courses/${courseId}/thumbnail`, fd, {
      headers: { "Content-Type": "multipart/form-data" },
    }).then((r) => r.data);
  },
  enroll: (courseId: string) => api.post<Enrollment>(`/courses/${courseId}/enroll`).then((r) => r.data),
  listStudents: (courseId: string) => api.get<Enrollment[]>(`/courses/${courseId}/students`).then((r) => r.data),
};

export const moduleService = {
  create: (courseId: string, payload: { title: string; description?: string }) =>
    api.post<Module>(`/courses/${courseId}/modules`, payload).then((r) => r.data),
  update: (moduleId: string, payload: { title?: string; description?: string }) =>
    api.put<Module>(`/modules/${moduleId}`, payload).then((r) => r.data),
  delete: (moduleId: string) => api.delete(`/modules/${moduleId}`).then((r) => r.data),
  reorder: (courseId: string, orderedIds: string[]) =>
    api.put(`/courses/${courseId}/modules/reorder`, { ordered_ids: orderedIds }).then((r) => r.data),
};

export const lessonService = {
  create: (
    moduleId: string,
    payload: {
      title: string;
      content?: string;
      topic?: string;
      video_url?: string;
      transcript?: string;
      duration_minutes?: number;
    }
  ) => api.post<Lesson>(`/modules/${moduleId}/lessons`, payload).then((r) => r.data),
  get: (lessonId: string) => api.get<Lesson>(`/lessons/${lessonId}`).then((r) => r.data),
  update: (
    lessonId: string,
    payload: Partial<{
      title: string;
      content: string;
      topic: string;
      video_url: string;
      transcript: string;
      duration_minutes: number;
    }>
  ) => api.put<Lesson>(`/lessons/${lessonId}`, payload).then((r) => r.data),
  delete: (lessonId: string) => api.delete(`/lessons/${lessonId}`).then((r) => r.data),
  reorder: (moduleId: string, orderedIds: string[]) =>
    api.put(`/modules/${moduleId}/lessons/reorder`, { ordered_ids: orderedIds }).then((r) => r.data),
  markComplete: (lessonId: string, isCompleted: boolean) =>
    api.post(`/lessons/${lessonId}/complete`, { is_completed: isCompleted }).then((r) => r.data),
  trackAccess: (lessonId: string) => api.post(`/lessons/${lessonId}/access`).then((r) => r.data),
};

export const dashboardService = {
  student: () => api.get<StudentDashboard>("/dashboard/student").then((r) => r.data),
  instructor: () => api.get<InstructorDashboard>("/dashboard/instructor").then((r) => r.data),
};

export const documentService = {
  upload: (payload: {
    courseId: string;
    file: File;
    moduleId?: string;
    lessonId?: string;
    resourceKind?: "material" | "transcript";
    onProgress?: (percent: number) => void;
  }) => {
    const fd = new FormData();
    fd.append("course_id", payload.courseId);
    fd.append("file", payload.file);
    if (payload.moduleId) fd.append("module_id", payload.moduleId);
    if (payload.lessonId) fd.append("lesson_id", payload.lessonId);
    fd.append("resource_kind", payload.resourceKind || "material");
    return api.post<DocumentItem>("/documents/upload", fd, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (evt) => {
        if (payload.onProgress && evt.total) {
          payload.onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    }).then((r) => r.data);
  },
  listByCourse: (courseId: string) => api.get<DocumentItem[]>(`/documents/course/${courseId}`).then((r) => r.data),
  getStatus: (documentId: string) => api.get<DocumentItem>(`/documents/${documentId}`).then((r) => r.data),
  retry: (documentId: string) => api.post<DocumentItem>(`/documents/${documentId}/retry`).then((r) => r.data),
  delete: (documentId: string) => api.delete(`/documents/${documentId}`).then((r) => r.data),
  downloadFile: async (documentId: string, filename: string) => {
    const token = tokenStorage.getAccess();
    const res = await fetch(`${API_URL}/documents/${documentId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to download file");
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const quizService = {
  generate: (payload: {
    course_id: string;
    lesson_id?: string;
    title?: string;
    topic?: string;
    difficulty: QuizDifficulty;
    num_questions: number;
    is_practice?: boolean;
    focus_topics?: string[];
    source_text?: string;
  }) => api.post<Quiz>("/quizzes/generate", payload).then((r) => r.data),
  listByCourse: (courseId: string) => api.get<Quiz[]>(`/quizzes/course/${courseId}`).then((r) => r.data),
  listStudentAvailable: () => api.get<Quiz[]>("/quizzes/student/available").then((r) => r.data),
  listInstructorAll: () => api.get<Quiz[]>("/quizzes/instructor/all").then((r) => r.data),
  get: (quizId: string) => api.get<Quiz>(`/quizzes/${quizId}`).then((r) => r.data),
  submit: (quizId: string, answers: Array<{ question_id: string; selected_answer: string }>) =>
    api.post<QuizAttemptResult>(`/quizzes/${quizId}/submit`, { answers }).then((r) => r.data),
  getAttempt: (attemptId: string) => api.get<QuizAttemptResult>(`/quizzes/attempts/${attemptId}`).then((r) => r.data),
  myHistory: (courseId?: string) =>
    api.get<QuizAttemptSummary[]>("/quizzes/mine/history", { params: courseId ? { course_id: courseId } : {} }).then((r) => r.data),
  update: (
    quizId: string,
    payload: Partial<{ title: string; description: string; topic: string; difficulty: QuizDifficulty }>
  ) => api.put<Quiz>(`/quizzes/${quizId}`, payload).then((r) => r.data),
  updateQuestion: (
    quizId: string,
    questionId: string,
    payload: Partial<{
      question_text: string;
      options: string[];
      correct_answer: string;
      explanation: string;
      topic: string;
      difficulty: QuizDifficulty;
    }>
  ) => api.put(`/quizzes/${quizId}/questions/${questionId}`, payload).then((r) => r.data),
  delete: (quizId: string) => api.delete(`/quizzes/${quizId}`).then((r) => r.data),
};

export const chatService = {
  createSession: (courseId: string, title?: string) =>
    api.post<ChatSession>("/chat/sessions", { course_id: courseId, title }).then((r) => r.data),
  listSessions: (courseId?: string) =>
    api.get<ChatSession[]>("/chat/sessions", { params: courseId ? { course_id: courseId } : {} }).then((r) => r.data),
  getSession: (sessionId: string) => api.get<ChatSession>(`/chat/sessions/${sessionId}`).then((r) => r.data),
  ask: (sessionId: string, question: string, topK = 4) =>
    api.post<ChatMessage>(`/chat/sessions/${sessionId}/ask`, { question, top_k: topK }).then((r) => r.data),
  clearMessages: (sessionId: string) => api.delete(`/chat/sessions/${sessionId}/messages`).then((r) => r.data),
  deleteSession: (sessionId: string) => api.delete(`/chat/sessions/${sessionId}`).then((r) => r.data),
};

export const analyticsService = {
  student: () => api.get<StudentAnalytics>("/analytics/student").then((r) => r.data),
  instructorCourse: (courseId: string) =>
    api.get<InstructorCourseAnalytics>(`/analytics/instructor/courses/${courseId}`).then((r) => r.data),
  instructorStudents: () => api.get<Array<{
    enrollment_id: string;
    student_id: string;
    student_name: string;
    student_email: string;
    course_id: string;
    course_title: string;
    enrolled_at: string;
    completed_lessons: number;
    total_lessons: number;
    progress_percentage: number;
    quiz_attempts: number;
    average_quiz_score: number | null;
  }>>("/analytics/instructor/students").then((r) => r.data),
  aiUsage: () => api.get<AIUsageSummary>("/analytics/ai-usage").then((r) => r.data),
};
