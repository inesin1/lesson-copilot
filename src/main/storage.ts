import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { AppMessageError, isLocale } from '../shared/i18n.cjs'
import { LessonNote, StudentProfile } from '../shared/types.js'

type StudentInput = Partial<Omit<StudentProfile, 'history'>> & { name: string }

function validLesson(note: LessonNote): boolean {
  return note && [note.date, note.topic, note.summary, note.homework].every((value) => typeof value === 'string')
    && Array.isArray(note.topErrors) && note.topErrors.every((value) => typeof value === 'string')
}

export class StudentStore {
  private filePath: string
  private students: StudentProfile[] = []

  constructor(projectRoot: string) {
    const dataDir = path.join(projectRoot, 'data')
    fs.mkdirSync(dataDir, { recursive: true })
    this.filePath = path.join(dataDir, 'students.json')
    if (!fs.existsSync(this.filePath)) return
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'))
      if (!Array.isArray(parsed)) throw new Error('Expected a student list')
      const ids = new Set<string>()
      this.students = parsed.map((record) => {
        if (!record || typeof record.id !== 'string' || !record.id.trim() || ids.has(record.id.trim())) {
          throw new Error('Invalid student identifier')
        }
        ids.add(record.id.trim())
        const history = record.history ?? []
        if (!Array.isArray(history) || !history.every(validLesson)) throw new Error('Invalid lesson history')
        const legacy = !('subject' in record)
        const profile = this.makeProfile({
          ...record,
          subject: legacy ? 'Russian as a foreign language' : record.subject,
          responseLanguage: legacy ? (record.supportLang === 'Simple Russian' ? 'ru' : 'en') : record.responseLanguage,
        })
        return { ...profile, history }
      })
    } catch {
      throw new AppMessageError('storeReadFailed', { path: 'data/students.json' })
    }
  }

  private save(next: StudentProfile[]): void {
    const temporary = `${this.filePath}.${randomUUID()}.tmp`
    try {
      fs.writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
      fs.renameSync(temporary, this.filePath)
    } catch {
      try { fs.rmSync(temporary, { force: true }) } catch { /* Preserve the original write error. */ }
      throw new AppMessageError('storeWriteFailed', { path: 'data/students.json' })
    }
    this.students = next
  }

  private makeProfile(input: Partial<StudentProfile> & { name: string }, previous?: StudentProfile): StudentProfile {
    const text = (value: unknown, limit = 300) => {
      if (typeof value !== 'string' || value.length > limit) throw new AppMessageError('profileInvalid')
      return value.trim()
    }
    const name = text(input.name)
    if (!name) throw new AppMessageError('profileNameRequired')
    const calendarAliases = input.calendarAliases ?? previous?.calendarAliases ?? []
    const level = input.level ?? previous?.level ?? ''
    const responseLanguage = input.responseLanguage ?? previous?.responseLanguage ?? ''
    const subject = text(input.subject ?? previous?.subject ?? '', 300)
    if (!Array.isArray(calendarAliases) || (responseLanguage !== '' && !isLocale(responseLanguage))) throw new AppMessageError('profileInvalid')
    return {
      id: previous?.id ?? (input.id ? text(input.id) : randomUUID()), name, subject, level: text(level),
      responseLanguage, calendarAliases: calendarAliases.map((alias) => text(alias)).filter(Boolean),
      nativeLang: text(input.nativeLang ?? previous?.nativeLang ?? ''),
      interests: text(input.interests ?? previous?.interests ?? '', 3000),
      goals: text(input.goals ?? previous?.goals ?? '', 3000),
      currentTopic: text(input.currentTopic ?? previous?.currentTopic ?? ''),
      notes: text(input.notes ?? previous?.notes ?? '', 10000), history: previous?.history ?? [],
    }
  }

  getAll(): StudentProfile[] { return this.students }
  getById(id: string): StudentProfile | undefined { return this.students.find((student) => student.id === id) }

  upsert(input: StudentInput): StudentProfile {
    if (!input || typeof input !== 'object') throw new AppMessageError('profileInvalid')
    const previous = input.id ? this.getById(input.id) : undefined
    if (input.id && !previous) throw new AppMessageError('profileNotFound')
    const saved = this.makeProfile(input, previous)
    this.save(previous ? this.students.map((student) => student.id === saved.id ? saved : student) : [...this.students, saved])
    return saved
  }

  delete(id: string): boolean {
    const next = this.students.filter((student) => student.id !== id)
    if (next.length === this.students.length) return false
    this.save(next)
    return true
  }

  appendLessonNote(studentId: string, note: LessonNote): void {
    const student = this.getById(studentId)
    if (!student) throw new AppMessageError('profileNotFound')
    const updated = { ...student, history: [...student.history, note] }
    this.save(this.students.map((item) => item.id === studentId ? updated : item))
  }

  matchFromCalendar(title: string, description: string, extractedName: string | null): StudentProfile | null {
    const extracted = extractedName?.trim().toLowerCase()
    const names = (student: StudentProfile) => [student.name, ...student.calendarAliases].map((name) => name.toLowerCase())
    const exact = this.students.filter((student) => names(student).includes(extracted ?? ''))
    if (exact.length) return exact.length === 1 ? exact[0] : null
    for (const text of [title, description]) {
      const matches = this.students.filter((student) => names(student).some((name) => {
        if (name.length < 2) return false
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu').test(text)
      }))
      if (matches.length) return matches.length === 1 ? matches[0] : null
    }
    return null
  }
}
