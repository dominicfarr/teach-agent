import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadState, saveState, registerLesson, findDue, getRecord } from '../src/state.js'

describe('loadState', () => {
  it('returns an empty array when the file does not exist', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    expect(loadState(path.join(dir, 'state.json'))).toEqual([])
  })
})

describe('registerLesson', () => {
  it('schedules review1 one day after completedAt', () => {
    const completedAt = new Date('2026-01-01T00:00:00.000Z')
    const state = registerLesson([], 'lesson-a', 'Explain X', completedAt)
    expect(state[0].review1.dueAt).toBe('2026-01-02T00:00:00.000Z')
    expect(state[0].review1.status).toBe('scheduled')
  })

  it('throws when the lessonId is already registered', () => {
    const state = registerLesson([], 'lesson-a', 'Explain X', new Date())
    expect(() => registerLesson(state, 'lesson-a', 'Explain X again', new Date())).toThrow()
  })
})

describe('saveState/loadState round-trip', () => {
  it('persists and reloads identical state', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const file = path.join(dir, 'state.json')
    const state = registerLesson([], 'lesson-a', 'Explain X', new Date('2026-01-01T00:00:00.000Z'))
    saveState(file, state)
    expect(loadState(file)).toEqual(state)
  })
})

describe('findDue', () => {
  it('includes a lesson whose review1 is due and excludes one that is not', () => {
    const due = registerLesson([], 'due-lesson', 'X', new Date('2026-01-01T00:00:00.000Z'))
    const notDue = registerLesson([], 'not-due-lesson', 'Y', new Date('2026-01-10T00:00:00.000Z'))
    const state = [...due, ...notDue]
    const result = findDue(state, new Date('2026-01-02T00:00:00.000Z'))
    expect(result).toEqual([{ lessonId: 'due-lesson', reviewNumber: 1 }])
  })
})

describe('getRecord', () => {
  it('finds a record by lessonId, or returns undefined', () => {
    const state = registerLesson([], 'lesson-a', 'Explain X', new Date())
    expect(getRecord(state, 'lesson-a')?.lessonId).toBe('lesson-a')
    expect(getRecord(state, 'missing')).toBeUndefined()
  })
})

describe('findDue review 2', () => {
  const review2State = (review2Status: 'scheduled' | 'done') => {
    const [record] = registerLesson([], 'lesson-a', 'X', new Date('2026-01-01T00:00:00.000Z'))
    return [
      {
        ...record,
        review1: { ...record.review1, status: 'done' as const },
        review2: { dueAt: '2026-01-03T00:00:00.000Z', status: review2Status },
      },
    ]
  }

  it('returns review 2 when it is scheduled and due', () => {
    const result = findDue(review2State('scheduled'), new Date('2026-01-03T00:00:00.000Z'))
    expect(result).toEqual([{ lessonId: 'lesson-a', reviewNumber: 2 }])
  })

  it('does not return review 2 once it is done', () => {
    const result = findDue(review2State('done'), new Date('2026-01-04T00:00:00.000Z'))
    expect(result).toEqual([])
  })
})

describe('saveState atomicity', () => {
  it('leaves no temp file behind after a successful write', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const file = path.join(dir, 'state.json')
    saveState(file, registerLesson([], 'lesson-a', 'X', new Date('2026-01-01T00:00:00.000Z')))
    expect(existsSync(file)).toBe(true)
    expect(existsSync(`${file}.tmp`)).toBe(false)
  })
})
