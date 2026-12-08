import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { registerLesson, saveState, loadState } from '../../src/state.js'
import { runReview } from '../../src/commands/review.js'

vi.mock('../../src/reviewLoop.js', () => ({
  runReviewLoop: vi.fn().mockResolvedValue({
    reviewNumber: 1,
    grade: { score: 4, verdict: 'pass', gaps: [] },
    schedule: { nextIntervalDays: 4, angle: 'x', difficulty: 'same', nextPrompt: 'Explain again' },
  }),
}))
import { runReviewLoop } from '../../src/reviewLoop.js'

describe('runReview', () => {
  it('refuses to run a review that is not due yet', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    saveState(statePath, registerLesson([], 'future', 'Explain X', new Date('2099-01-01T00:00:00.000Z')))
    await expect(runReview({
      args: ['--lesson', 'future'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async () => 'my explanation',
    })).rejects.toThrow(/not due/i)
  })

  it('refuses to re-run a review slot already marked done, with a distinct message', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const state = registerLesson([], 'done-lesson', 'Explain X', new Date('2020-01-01T00:00:00.000Z'))
    state[0].review1.status = 'done'
    saveState(statePath, state)
    await expect(runReview({
      args: ['--lesson', 'done-lesson'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async () => 'my explanation',
    })).rejects.toThrow(/already completed/i)
  })

  it('on a due review 1, records the grade and schedules review2 with the clamped interval', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    saveState(statePath, registerLesson([], 'due-lesson', 'Explain X', new Date('2020-01-01T00:00:00.000Z')))
    await runReview({
      args: ['--lesson', 'due-lesson'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async () => 'my explanation',
    })
    const state = loadState(statePath)
    expect(state[0].review1.status).toBe('done')
    expect(state[0].review1.tailoring).toEqual({ angle: 'x', difficulty: 'same', nextPrompt: 'Explain again' })
    expect(state[0].review2.dueAt).toBe('2026-01-05T00:00:00.000Z')
  })

  it('on a due review 2, prompts with review1.tailoring.nextPrompt, records outcome, and prints the recap', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const state = registerLesson([], 'due-lesson-2', 'Explain X', new Date('2020-01-01T00:00:00.000Z'))
    state[0].review1.status = 'done'
    state[0].review1.explanation = 'first explanation'
    state[0].review1.grade = { score: 4, verdict: 'pass', gaps: [] }
    state[0].review1.gradedAt = '2020-01-02T00:00:00.000Z'
    state[0].review1.tailoring = { angle: 'application', difficulty: 'harder', nextPrompt: 'Apply X to a new case' }
    state[0].review2 = { dueAt: '2020-01-05T00:00:00.000Z', status: 'scheduled' }
    saveState(statePath, state)

    vi.mocked(runReviewLoop).mockResolvedValueOnce({
      reviewNumber: 2,
      grade: { score: 5, verdict: 'pass', gaps: [] },
      outcome: 'mastered',
    })

    let capturedQuestion: string | undefined
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    await runReview({
      args: ['--lesson', 'due-lesson-2'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async (question) => {
        capturedQuestion = question
        return 'second explanation'
      },
    })

    const printed = logSpy.mock.calls.map((call) => call.join(' ')).join('\n')
    logSpy.mockRestore()

    expect(capturedQuestion).toContain('Apply X to a new case')

    const updated = loadState(statePath)
    expect(updated[0].review2.status).toBe('done')
    expect(updated[0].review2.explanation).toBe('second explanation')
    expect(updated[0].outcome).toBe('mastered')

    expect(printed).toMatch(/mastered/)
  })

  it('on a due review 2 with no tailoring recorded, falls back to conceptSummary as the prompt', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const state = registerLesson([], 'due-lesson-2-no-tailoring', 'Explain X from scratch', new Date('2020-01-01T00:00:00.000Z'))
    state[0].review1.status = 'done'
    state[0].review2 = { dueAt: '2020-01-05T00:00:00.000Z', status: 'scheduled' }
    saveState(statePath, state)

    vi.mocked(runReviewLoop).mockResolvedValueOnce({
      reviewNumber: 2,
      grade: { score: 2, verdict: 'fail', gaps: ['core idea'] },
      outcome: 'needs-reteach',
    })

    let capturedQuestion: string | undefined
    await runReview({
      args: ['--lesson', 'due-lesson-2-no-tailoring'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async (question) => {
        capturedQuestion = question
        return 'second explanation'
      },
    })

    expect(capturedQuestion).toContain('Explain X from scratch')
    expect(loadState(statePath)[0].outcome).toBe('needs-reteach')
  })

  it('refuses to re-run review 2 once it is already marked done', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const state = registerLesson([], 'done-lesson-2', 'Explain X', new Date('2020-01-01T00:00:00.000Z'))
    state[0].review1.status = 'done'
    state[0].review2 = { dueAt: '2020-01-05T00:00:00.000Z', status: 'done' }
    saveState(statePath, state)

    await expect(runReview({
      args: ['--lesson', 'done-lesson-2'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async () => 'my explanation',
    })).rejects.toThrow(/already completed/i)
  })

  it('leaves state untouched when the review loop rejects (no partial write)', async () => {
    vi.mocked(runReviewLoop).mockRejectedValueOnce(new Error('model unreachable'))

    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const before = registerLesson([], 'due-lesson', 'Explain X', new Date('2020-01-01T00:00:00.000Z'))
    saveState(statePath, before)

    await expect(runReview({
      args: ['--lesson', 'due-lesson'],
      statePath,
      now: new Date('2026-01-01T00:00:00.000Z'),
      model: {} as any,
      prompt: async () => 'my explanation',
    })).rejects.toThrow('model unreachable')

    expect(loadState(statePath)).toEqual(before)
  })
})
