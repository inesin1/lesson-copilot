export type Locale = 'en' | 'ru' | 'de'
export type LocalizedMessage = { key: string; params?: Record<string, string | number> }

export type TutorAction = 'topics' | 'exercise' | 'errors' | 'explain' | 'screen' | 'summary_hw' | 'custom'

export interface LessonNote {
  date: string
  topic: string
  summary: string
  homework: string
  topErrors: string[]
}

export interface StudentProfile {
  id: string
  name: string
  subject: string
  level: string
  responseLanguage: Locale | ''
  nativeLang: string
  calendarAliases: string[]
  interests: string
  goals: string
  currentTopic: string
  notes: string
  history: LessonNote[]
}

export interface Utterance {
  speaker: 'student' | 'teacher'
  text: string
  time: string
}

export interface CalendarLesson {
  uid: string
  title: string
  description: string
  start: Date
  end: Date
  extractedName: string | null
  status: 'active' | 'upcoming'
}

export interface CalendarSyncResult {
  configured: boolean
  lesson: {
    title: string
    startsAt: string
    endsAt: string
    status: 'active' | 'upcoming'
    extractedName: string | null
    matchedStudentId: string | null
    matchedStudentName: string | null
  } | null
  error?: LocalizedMessage
}

export interface SummaryHwResult {
  chatMessage: string
  internalSummary: string
  topErrors: string[]
}
