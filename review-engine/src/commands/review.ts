import type { LanguageModel } from 'ai'
import { loadState, saveState, getRecord } from '../state.js'
import { runReviewLoop } from '../reviewLoop.js'
import { getFlag } from '../io.js'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

export async function runReview(opts: {
  args: string[]
  statePath: string
  now: Date
  model: LanguageModel
  prompt: (question: string) => Promise<string>
}): Promise<void> {
  const { args, statePath, now, model, prompt } = opts

  const lessonId = getFlag(args, '--lesson')
  if (!lessonId) {
    throw new Error('Usage: review --lesson <id>')
  }

  const state = loadState(statePath)
  const record = getRecord(state, lessonId)
  if (!record) {
    throw new Error(`Lesson not registered: ${lessonId}`)
  }

  // review2.dueAt is only ever populated once review1 has been graded and
  // scheduled it, so its presence is what tells us review2 is the pending slot.
  const reviewNumber: 1 | 2 = record.review2.dueAt !== '' ? 2 : 1
  const slot = reviewNumber === 1 ? record.review1 : record.review2

  if (new Date(slot.dueAt) > now) {
    throw new Error(`Lesson not due yet: ${lessonId}`)
  }
  if (slot.status === 'done') {
    throw new Error(`Review already completed: ${lessonId}`)
  }

  const question = reviewNumber === 1
    ? record.conceptSummary
    : record.review1.tailoring?.nextPrompt ?? record.conceptSummary

  const explanation = await prompt(`${question}\n> `)

  const result = await runReviewLoop({
    model,
    conceptSummary: record.conceptSummary,
    explanation,
    reviewNumber,
  })

  slot.explanation = explanation
  slot.grade = result.grade
  slot.gradedAt = now.toISOString()
  slot.status = 'done'

  if (result.reviewNumber === 1) {
    const { nextIntervalDays, ...tailoring } = result.schedule
    record.review1.tailoring = tailoring
    record.review2.dueAt = new Date(now.getTime() + nextIntervalDays * ONE_DAY_MS).toISOString()
  } else {
    record.outcome = result.outcome
  }

  saveState(statePath, state)

  console.log(`Review ${reviewNumber} recorded for ${lessonId}: ${result.grade.verdict} (score ${result.grade.score}).`)
  if (result.grade.gaps.length > 0) {
    console.log(`Gaps: ${result.grade.gaps.join('; ')}`)
  }
  if (result.reviewNumber === 1) {
    console.log(
      `Next review due ${record.review2.dueAt} ` +
        `(angle: ${result.schedule.angle}, difficulty: ${result.schedule.difficulty}).`,
    )
  } else {
    console.log(`Final outcome: ${result.outcome}.`)
  }
}
