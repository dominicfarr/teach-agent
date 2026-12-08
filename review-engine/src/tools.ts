import { tool } from 'ai'
import { z } from 'zod'

export const gradeExplanationParameters = z.object({
  score: z.number().int().min(1).max(5),
  verdict: z.enum(['pass', 'fail']),
  gaps: z.array(z.string()),
})

export const scheduleNextReviewParameters = z.object({
  nextIntervalDays: z.number().int().min(1).max(14),
  angle: z.string(),
  difficulty: z.enum(['easier', 'same', 'harder']),
  nextPrompt: z.string(),
})

export function buildGradeExplanationTool() {
  return tool({
    description:
      'Grade the learner\'s explanation of the concept: give a 1-5 score, a pass/fail verdict, and the specific gaps in their understanding.',
    inputSchema: gradeExplanationParameters,
    execute: async (input) => input,
  })
}

export function buildScheduleNextReviewTool() {
  return tool({
    description:
      "Decide the next review's schedule and tailoring, aimed at strengthening the " +
      'learner\'s understanding and recall — use both axes purposefully, not just one. ' +
      'After a fail: prefer an easier difficulty and an angle that directly targets the ' +
      'gaps, so the correction lands before anything harder is attempted, and prefer a ' +
      'shorter interval (closer to 3 days) so the fix is reinforced soon. After a strong ' +
      'pass: prefer a harder difficulty and an angle that pushes toward deeper transfer, ' +
      'since the basics are solid, and prefer a longer interval (closer to 5 days), since ' +
      "mastered material needs less frequent review. For a borderline pass, use judgment " +
      'to keep the next review at a productive difficulty rather than defaulting to "same". ' +
      'The interval is clamped to 3-5 days regardless of what you choose.',
    inputSchema: scheduleNextReviewParameters,
    execute: async (input) => ({
      ...input,
      nextIntervalDays: Math.min(Math.max(input.nextIntervalDays, 3), 5),
    }),
  })
}
