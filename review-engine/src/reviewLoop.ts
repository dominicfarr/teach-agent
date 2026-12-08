import { generateText, type GenerateTextResult, type LanguageModel, type ModelMessage, type ToolSet } from 'ai'
import { buildGradeExplanationTool, buildScheduleNextReviewTool } from './tools.js'
import type { GradeResult, Tailoring } from './state.js'

export const MASTERY_THRESHOLD = 4

export type ReviewLoopResult =
  | { reviewNumber: 1; grade: GradeResult; schedule: Tailoring & { nextIntervalDays: number } }
  | { reviewNumber: 2; grade: GradeResult; outcome: 'mastered' | 'needs-reteach' }

/**
 * Reads the output of a forced tool call from a `generateText` result.
 *
 * A forced `toolChoice` is a request, not a guarantee: against real models
 * (confirmed with llama3.1 via Ollama) the model sometimes calls a
 * *different* tool than the one forced, and the `ai` SDK does not always
 * catch that itself (it only reliably throws `AI_ToolChoiceViolationError`
 * when the model calls no tool at all). An unguarded `toolResults[0].output`
 * read would then either throw an unhelpful TypeError (if the call also
 * failed its own schema validation) or silently return the wrong tool's
 * output typed as if it were the right one (silent data corruption). This
 * throws a clear, specific error in both cases instead, so the real failure
 * reason is visible at the command boundary that catches it.
 */
function readForcedToolOutput<T, TOOLS extends ToolSet>(
  result: GenerateTextResult<TOOLS, any, any>,
  toolName: string,
): T {
  const toolResult = result.toolResults[0]
  if (!toolResult || toolResult.toolName !== toolName) {
    // Distinguish two failure modes that otherwise look identical: the model
    // ignoring the forced tool choice entirely (known llama3.1 flakiness)
    // vs. the model calling the right tool with input the Zod schema
    // rejected (e.g. nextIntervalDays outside [1, 14]) — a sanctioned
    // guardrail (the schema must reject, never clamp-and-pass-through), but
    // one that's worth telling apart from "didn't call the tool" in logs.
    // A schema-rejected call never reaches `toolResults`; instead the SDK
    // records it as a `tool-error` content part.
    const toolError = (result.content ?? []).find(
      (part: { type: string; toolName?: string; error?: unknown }) =>
        part.type === 'tool-error' && part.toolName === toolName,
    ) as { error?: unknown } | undefined
    const schemaDetail = toolError
      ? ` The model did call '${toolName}', but its input was schema-rejected ` +
        `(invalid tool input): ${String(toolError.error)}`
      : ''
    throw new Error(
      `Expected a forced call to '${toolName}' but got ` +
        `${toolResult ? `a call to '${toolResult.toolName}'` : 'no tool result'} ` +
        `(finishReason: ${result.finishReason}).${schemaDetail}`,
    )
  }
  return toolResult.output as T
}

export async function runReviewLoop(opts: {
  model: LanguageModel
  conceptSummary: string
  explanation: string
  reviewNumber: 1 | 2
}): Promise<ReviewLoopResult> {
  const { model, conceptSummary, explanation, reviewNumber } = opts

  const tools = {
    gradeExplanation: buildGradeExplanationTool(),
    scheduleNextReview: buildScheduleNextReviewTool(),
  }

  const messages: ModelMessage[] = [
    {
      role: 'user',
      content: `Concept: ${conceptSummary}\n\nLearner's explanation: ${explanation}`,
    },
  ]

  // No stopWhen: each call forces exactly one tool call and should stop
  // after that one step, which is generateText's default (isStepCount(1)).
  const gradeCall = await generateText({
    model,
    tools,
    toolChoice: { type: 'tool', toolName: 'gradeExplanation' },
    messages,
  })

  const grade = readForcedToolOutput<GradeResult, typeof tools>(gradeCall, 'gradeExplanation')

  if (reviewNumber === 2) {
    return {
      reviewNumber: 2,
      grade,
      outcome: grade.score >= MASTERY_THRESHOLD ? 'mastered' : 'needs-reteach',
    }
  }

  // Deliberately a fresh conversation, not `messages` extended with the
  // grade call's responseMessages: forcing toolChoice on a conversation
  // that already contains one completed tool-call round reliably made
  // real models (llama3.1 via Ollama) ignore the forced tool choice and
  // return prose instead, which the SDK turns into a thrown
  // AI_ToolChoiceViolationError. A fresh conversation with the grade
  // rendered as plain text avoids that failure mode.
  const scheduleMessages: ModelMessage[] = [
    {
      role: 'user',
      content:
        `Concept: ${conceptSummary}\n\nLearner's explanation: ${explanation}\n\n` +
        `The learner was graded: score ${grade.score}/5, verdict ${grade.verdict}, ` +
        `gaps: [${grade.gaps.join(', ')}]. Decide the next review's schedule and tailoring.`,
    },
  ]

  const scheduleCall = await generateText({
    model,
    tools,
    toolChoice: { type: 'tool', toolName: 'scheduleNextReview' },
    messages: scheduleMessages,
  })

  const schedule = readForcedToolOutput<Tailoring & { nextIntervalDays: number }, typeof tools>(
    scheduleCall,
    'scheduleNextReview',
  )

  return { reviewNumber: 1, grade, schedule }
}
