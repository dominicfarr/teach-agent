import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

export type GradeResult = { score: number; verdict: 'pass' | 'fail'; gaps: string[] }

export type Tailoring = { angle: string; difficulty: 'easier' | 'same' | 'harder'; nextPrompt: string }

export type ReviewSlot = {
  dueAt: string
  status: 'scheduled' | 'done'
  explanation?: string
  grade?: GradeResult
  gradedAt?: string
  tailoring?: Tailoring
}

export type LessonReviewRecord = {
  lessonId: string
  conceptSummary: string
  completedAt: string
  review1: ReviewSlot
  review2: ReviewSlot
  outcome?: 'mastered' | 'needs-reteach'
}

export type ReviewState = LessonReviewRecord[]

const ONE_DAY_MS = 24 * 60 * 60 * 1000

export function loadState(path: string): ReviewState {
  if (!existsSync(path)) return []
  return JSON.parse(readFileSync(path, 'utf8')) as ReviewState
}

export function saveState(path: string, state: ReviewState): void {
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2))
  renameSync(tmp, path)
}

export function registerLesson(
  state: ReviewState,
  lessonId: string,
  conceptSummary: string,
  completedAt: Date,
): ReviewState {
  if (state.some((r) => r.lessonId === lessonId)) {
    throw new Error(`Lesson already registered: ${lessonId}`)
  }
  const record: LessonReviewRecord = {
    lessonId,
    conceptSummary,
    completedAt: completedAt.toISOString(),
    review1: {
      dueAt: new Date(completedAt.getTime() + ONE_DAY_MS).toISOString(),
      status: 'scheduled',
    },
    review2: { dueAt: '', status: 'scheduled' },
  }
  return [...state, record]
}

export function findDue(
  state: ReviewState,
  now: Date,
): Array<{ lessonId: string; reviewNumber: 1 | 2 }> {
  const due: Array<{ lessonId: string; reviewNumber: 1 | 2 }> = []
  const isDue = (dueAt: string) => dueAt !== '' && new Date(dueAt).getTime() <= now.getTime()
  for (const record of state) {
    if (record.review1.status === 'scheduled') {
      if (isDue(record.review1.dueAt)) due.push({ lessonId: record.lessonId, reviewNumber: 1 })
    } else if (record.review2.status === 'scheduled' && isDue(record.review2.dueAt)) {
      due.push({ lessonId: record.lessonId, reviewNumber: 2 })
    }
  }
  return due
}

export function getRecord(state: ReviewState, lessonId: string): LessonReviewRecord | undefined {
  return state.find((r) => r.lessonId === lessonId)
}
