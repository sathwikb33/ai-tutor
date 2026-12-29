export type RoleType = "student" | "instructor" | "admin";
export type DifficultyType = "Beginner" | "Intermediate" | "Advanced";
export type QuizDifficulty = "Easy" | "Medium" | "Hard";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: RoleType;
  bio: string;
  avatar_url: string;
  is_active: boolean;
  organization_id: string;
  organization_name?: string | null;
  organization_slug?: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  environment: string;
  database: { connected: boolean; dialect: string; pgvector_enabled: boolean; detail: string };
  redis: { connected: boolean; mode: string };
  ai: { provider: string; mock_mode: boolean; chat_model: string; embedding_model: string; api_key_configured: boolean };
  rate_limiter: string;
  storage: { ready: boolean; max_upload_size_mb: number };
  timestamp: string;
}

export interface LessonResource {
  id: string;
  original_filename: string;
  file_type: string;
  resource_kind: string;
  file_size_bytes: number;
  status: "pending" | "processing" | "completed" | "failed";
  chunk_count: number;
  created_at: string;
}

export interface Lesson {
  id: string;
  course_id: string;
  module_id: string;
  title: string;
  content: string;
  topic: string;
  video_url: string;
  transcript: string;
  duration_minutes: number;
  order_index: number;
  is_completed: boolean;
  completed_at?: string | null;
  resources: LessonResource[];
  created_at: string;
  updated_at: string;
}

export interface LessonSummary {
  id: string;
  course_id: string;
  module_id: string;
  title: string;
  topic: string;
  duration_minutes: number;
  order_index: number;
  has_video: boolean;
  is_completed: boolean;
}

export interface Module {
  id: string;
  course_id: string;
  title: string;
  description: string;
  order_index: number;
  lessons: Lesson[];
  lesson_count: number;
  completed_count: number;
  completion_percentage: number;
  created_at: string;
  updated_at: string;
}

export interface ModulePreview {
  id: string;
  title: string;
  description: string;
  order_index: number;
  lessons: LessonSummary[];
  lesson_count: number;
}

export interface Course {
  id: string;
  organization_id: string;
  instructor_id: string;
  instructor_name: string;
  title: string;
  description: string;
  category: string;
  difficulty: DifficultyType;
  thumbnail_url: string;
  is_published: boolean;
  module_count: number;
  lesson_count: number;
  enrolled_count: number;
  is_enrolled: boolean;
  progress_percentage: number;
  last_lesson_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CourseDetail extends Course {
  modules: Module[];
}

export interface CourseCatalogDetail extends Course {
  modules: ModulePreview[];
}

export interface Enrollment {
  id: string;
  course_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  enrolled_at: string;
  last_lesson_id?: string | null;
  last_accessed_at?: string | null;
  completed_lessons: number;
  total_lessons: number;
  progress_percentage: number;
  average_quiz_score?: number | null;
}

export interface DocumentItem {
  id: string;
  course_id: string;
  module_id?: string | null;
  lesson_id?: string | null;
  uploaded_by?: string | null;
  original_filename: string;
  file_type: string;
  content_type: string;
  file_size_bytes: number;
  resource_kind: string;
  status: "pending" | "processing" | "completed" | "failed";
  error_message: string;
  chunk_count: number;
  retry_count: number;
  embedding_model: string;
  created_at: string;
  updated_at: string;
}

export interface QuizQuestion {
  id: string;
  question_text: string;
  options: string[];
  topic: string;
  difficulty: string;
  order_index: number;
  correct_answer?: string;
  explanation?: string;
}

export interface Quiz {
  id: string;
  course_id: string;
  lesson_id?: string | null;
  title: string;
  description: string;
  topic: string;
  difficulty: string;
  is_practice: boolean;
  is_ai_generated: boolean;
  ai_provider: string;
  total_tokens: number;
  question_count: number;
  attempt_count: number;
  average_score?: number | null;
  best_score?: number | null;
  created_at: string;
  questions?: QuizQuestion[];
}

export interface QuizAnswerResult {
  question_id: string;
  question_text: string;
  options: string[];
  selected_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
  topic: string;
  difficulty: string;
}

export interface QuizAttemptResult {
  id: string;
  quiz_id: string;
  quiz_title: string;
  course_id: string;
  student_id: string;
  score: number;
  total_questions: number;
  percentage: number;
  submitted_at: string;
  results: QuizAnswerResult[];
}

export interface QuizAttemptSummary {
  id: string;
  quiz_id: string;
  quiz_title: string;
  course_id: string;
  course_title: string;
  topic: string;
  difficulty: string;
  score: number;
  total_questions: number;
  percentage: number;
  submitted_at: string;
}

export interface ChatSource {
  document_id: string;
  filename: string;
  lesson_id?: string | null;
  lesson_title?: string | null;
  module_id?: string | null;
  chunk_index: number;
  excerpt: string;
  score: number;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  ai_provider: string;
  created_at: string;
}

export interface ChatSession {
  id: string;
  course_id: string;
  course_title: string;
  user_id: string;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
  messages?: ChatMessage[];
}

export interface ActivityItem {
  id: string;
  action: string;
  description: string;
  course_id?: string | null;
  created_at: string;
}

export interface TopicPerformance {
  topic: string;
  correct: number;
  total: number;
  percentage: number;
  is_weak: boolean;
}

export interface LessonRecommendation {
  lesson_id: string;
  lesson_title: string;
  course_id: string;
  course_title: string;
  module_id: string;
  topic: string;
  topic_score: number;
  reason: string;
  is_completed: boolean;
}

export interface StudentDashboard {
  enrolled_courses: number;
  completed_lessons: number;
  total_lessons: number;
  overall_progress_percentage: number;
  quizzes_attempted: number;
  average_quiz_score: number;
  continue_learning: Array<{
    course_id: string;
    course_title: string;
    category: string;
    difficulty: string;
    thumbnail_url: string;
    progress_percentage: number;
    completed_lessons: number;
    total_lessons: number;
    last_lesson_id?: string | null;
    last_lesson_title?: string | null;
    last_accessed_at?: string | null;
  }>;
  recent_activity: ActivityItem[];
  weak_topics: TopicPerformance[];
  recommended_lessons: LessonRecommendation[];
}

export interface InstructorDashboard {
  total_courses: number;
  published_courses: number;
  total_students: number;
  total_lessons: number;
  total_documents: number;
  total_quizzes: number;
  average_completion_rate: number;
  average_quiz_score: number;
  course_analytics: Array<{
    course_id: string;
    title: string;
    is_published: boolean;
    enrolled_students: number;
    total_lessons: number;
    average_completion_rate: number;
    average_quiz_score: number;
    quiz_attempts: number;
  }>;
  recent_activity: ActivityItem[];
}

export interface StudentAnalytics {
  weak_threshold: number;
  overall_average_score: number;
  total_attempts: number;
  total_questions_answered: number;
  total_correct: number;
  topics: TopicPerformance[];
  weak_topics: TopicPerformance[];
  strong_topics: TopicPerformance[];
  recommendations: LessonRecommendation[];
  score_trend: Array<{
    attempt_id: string;
    date: string;
    percentage: number;
    score: number;
    total: number;
    quiz_title: string;
  }>;
  course_breakdown: Array<{
    course_id: string;
    course_title: string;
    progress_percentage: number;
    completed_lessons: number;
    total_lessons: number;
    quiz_attempts: number;
    average_quiz_score: number;
  }>;
}

export interface InstructorCourseAnalytics {
  course_id: string;
  course_title: string;
  is_published: boolean;
  enrolled_students: number;
  total_lessons: number;
  average_completion_rate: number;
  average_quiz_score: number;
  quiz_attempts: number;
  weak_topics: TopicPerformance[];
  student_performance: Array<{
    student_id: string;
    student_name: string;
    student_email: string;
    completed_lessons: number;
    total_lessons: number;
    progress_percentage: number;
    quiz_attempts: number;
    average_quiz_score: number;
  }>;
}

export interface AIUsageSummary {
  total_requests: number;
  total_tokens: number;
  by_operation: Array<{ operation: string; requests: number; tokens: number }>;
  by_provider: Array<{ provider: string; requests: number; tokens: number }>;
  recent_logs: Array<{
    id: string;
    operation: string;
    provider: string;
    model: string;
    total_tokens: number;
    status: string;
    created_at: string;
  }>;
}
