import { describe, it, expect, vi } from 'vitest'
import { runReviewLoop } from '../src/reviewLoop.js'

vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>()
  return { ...actual, generateText: vi.fn() }
})
import { generateText } from 'ai'

// Verified against the installed ai@7.1.1 type definitions
// (node_modules/ai/dist/index-eqhP8EHS.d.ts, StaticToolResult/DynamicToolResult):
// a forced tool call's execute() output lands in `result.toolResults[0].output`,
// with sibling fields `type: 'tool-result'`, `toolCallId`, `toolName`, `input`.
// This matches the brief's original mock shape, so no adjustment was needed.
function mockToolResult(toolName: string, output: unknown) {
  return {
    toolResults: [{ type: 'tool-result', toolCallId: 't1', toolName, input: {}, output }],
  } as any
}

describe('runReviewLoop', () => {
  it('review 1: grades then schedules, clamping is tools.ts\'s job not this one', async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(mockToolResult('gradeExplanation', { score: 3, verdict: 'pass', gaps: ['timing'] }))
      .mockResolvedValueOnce(mockToolResult('scheduleNextReview', { nextIntervalDays: 4, angle: 'x', difficulty: 'same', nextPrompt: 'y' }))

    const result = await runReviewLoop({
      model: {} as any,
      conceptSummary: 'Explain tool schemas',
      explanation: 'A schema tells the model what shape to return',
      reviewNumber: 1,
    })

    expect(result).toEqual({
      reviewNumber: 1,
      grade: { score: 3, verdict: 'pass', gaps: ['timing'] },
      schedule: { nextIntervalDays: 4, angle: 'x', difficulty: 'same', nextPrompt: 'y' },
    })
    expect(generateText).toHaveBeenCalledTimes(2)
  })

  it('review 2: grades only, score >= 4 maps to mastered', async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(mockToolResult('gradeExplanation', { score: 5, verdict: 'pass', gaps: [] }))

    const result = await runReviewLoop({
      model: {} as any,
      conceptSummary: 'Explain tool schemas',
      explanation: 'A schema tells the model what shape to return, and the SDK validates it',
      reviewNumber: 2,
    })

    expect(result).toEqual({
      reviewNumber: 2,
      grade: { score: 5, verdict: 'pass', gaps: [] },
      outcome: 'mastered',
    })
    expect(generateText).toHaveBeenCalledTimes(1)
  })

  it('review 2: score below threshold maps to needs-reteach', async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(mockToolResult('gradeExplanation', { score: 2, verdict: 'fail', gaps: ['core idea'] }))

    const result = await runReviewLoop({
      model: {} as any,
      conceptSummary: 'Explain tool schemas',
      explanation: 'not sure',
      reviewNumber: 2,
    })

    expect(result).toMatchObject({ outcome: 'needs-reteach' })
  })

  it('distinguishes a schema-rejected tool call from no call at all in the thrown message', async () => {
    vi.mocked(generateText).mockResolvedValueOnce({
      toolResults: [],
      content: [
        {
          type: 'tool-error',
          toolCallId: 't1',
          toolName: 'gradeExplanation',
          input: { score: 99, verdict: 'pass', gaps: [] },
          error: 'score: Number must be less than or equal to 5',
          dynamic: true,
        },
      ],
      finishReason: 'tool-calls',
    } as any)

    await expect(runReviewLoop({
      model: {} as any,
      conceptSummary: 'Explain tool schemas',
      explanation: 'anything',
      reviewNumber: 1,
    })).rejects.toThrow(/schema-rejected.*score: Number must be less than or equal to 5/s)
  })

  it('propagates a rejected generateText call rather than swallowing it', async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error('tool arguments failed schema validation'))

    await expect(runReviewLoop({
      model: {} as any,
      conceptSummary: 'Explain tool schemas',
      explanation: 'anything',
      reviewNumber: 1,
    })).rejects.toThrow('tool arguments failed schema validation')
  })
})
