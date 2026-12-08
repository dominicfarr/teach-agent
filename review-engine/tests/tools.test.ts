import { describe, it, expect } from 'vitest'
import { buildGradeExplanationTool, buildScheduleNextReviewTool } from '../src/tools.js'

describe('buildGradeExplanationTool', () => {
  it('passes a valid grade through unchanged', async () => {
    const tool = buildGradeExplanationTool()
    const result = await tool.execute!({ score: 3, verdict: 'pass', gaps: ['timing'] }, {} as any)
    expect(result).toEqual({ score: 3, verdict: 'pass', gaps: ['timing'] })
  })
})

describe('buildScheduleNextReviewTool', () => {
  it('steers the model on both axes toward strengthening recall', () => {
    const tool = buildScheduleNextReviewTool()
    const description = tool.description ?? ''
    expect(description).toContain('fail')
    expect(description).toContain('easier')
    expect(description).toContain('shorter interval')
    expect(description).toContain('strong pass')
    expect(description).toContain('harder')
    expect(description).toContain('longer interval')
  })

  it.each([
    [1, 3],
    [10, 5],
    [4, 4],
  ])('clamps nextIntervalDays %i to %i', async (input, expected) => {
    const tool = buildScheduleNextReviewTool()
    const result: any = await tool.execute!(
      { nextIntervalDays: input, angle: 'retrieval practice', difficulty: 'same', nextPrompt: 'Explain again' },
      {} as any,
    )
    expect(result.nextIntervalDays).toBe(expected)
  })
})
