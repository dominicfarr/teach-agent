# Spaced-Repetition Review Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A TypeScript/Node CLI (`review-engine/`) that registers a completed lesson, reports which spaced-repetition reviews are due, and runs a review session where a real tool-calling agent loop grades a free-text self-explanation and — on review 1 only — decides review 2's timing, difficulty, angle, and prompt.

**Architecture:** A small layered module set — a state module (JSON file, atomic writes), a model/provider-resolution module, a tools module (Zod schemas + guardrail `execute()`s for the two forced tool calls), a pure review-loop module that drives the two-step `generateText` call, and three thin CLI commands (`complete`, `due`, `review`) that wire state + loop + stdin together. Tests mock the model boundary (`generateText` from `ai`) so the suite never needs a live Ollama server; a final manual task exercises the real thing against the `llama3.1` model already pulled locally.

**Tech Stack:** Node + TypeScript (run via `tsx`, no build step), Vercel AI SDK (`ai`), `ollama-ai-provider` (default) and `@ai-sdk/anthropic` (swap-in), `zod` for tool schemas, `vitest` for tests.

**Spec:** `docs/specs/2026-12-04-spaced-repetition-review-engine-design.md`

## Global Constraints

- TypeScript/Node, Vercel AI SDK primitives only (`generateText`, `stopWhen`, `toolChoice`, Zod tool schemas) — no Claude Agent SDK.
- `stopWhen: stepCountIs(2)` on the review loop — tight to the actual max (grade, then schedule).
- `nextIntervalDays` is always clamped server-side into `[3, 5]`; the model's raw value is never trusted or passed through.
- Exactly two review sessions per lesson; nothing re-enters the cycle after review 2's outcome is recorded.
- `state.json` writes are atomic (write to temp file, then rename); a failed API call or schema-validation failure aborts with no partial write.
- Default provider is `ollama` (model `llama3.1`, local, free) via `TEACH_REVIEW_PROVIDER`/`TEACH_REVIEW_MODEL`/`OLLAMA_BASE_URL` env vars; `anthropic` is a one-line env swap, not a code change.
- Registering a `lessonId` that's already in `state.json` is rejected, never silently overwritten.
- Console I/O only in v1 — no HTML output, no notifications/cron.

## Review Focus

- Ollama (or whichever provider) unreachable when `review` runs: a clear, single-line error, not a raw stack trace or a partial state write.
- A forced tool call whose arguments fail Zod validation (garbled/incomplete model output): the session aborts cleanly with no partial write, same as a network failure.
- First-ever run, before `data/state.json` exists: treated as an empty review list, not a crash.
- `complete --lesson <id>` where `<id>` doesn't match any file under `../lessons/`: a non-fatal warning is printed, but the lesson still registers (the engine is intentionally topic-agnostic and doesn't require a lesson file to exist).
- Re-running `review --lesson <id>` for a slot already `status: 'done'`: refused with a distinct "already completed" message, not conflated with the "not due yet" guardrail message.

---

## Task 1: Project Scaffolding

**Files:**
- Create: `review-engine/package.json`
- Create: `review-engine/tsconfig.json`
- Create: `review-engine/.env.example`
- Create: `review-engine/.gitignore`
- Create: `review-engine/src/.gitkeep` (removed once Task 2 adds real files)
- Create: `review-engine/tests/smoke.test.ts`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: a working `npm install` / `npm test` / `tsx` toolchain every later task builds on. Scripts in `package.json`: `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`.

- [ ] **Step 1: Initialize git for the whole `teach-agent` workspace**

Run: `cd /Users/dom/teach-agent && git init && git add -A && git commit -m "chore: initial commit of existing teaching workspace"`
Expected: a `.git` directory now exists at `/Users/dom/teach-agent/.git`, and `git log -1` shows the commit. (The workspace wasn't a git repo before this plan; this is the one-time setup the plan's commit discipline needs.)

- [ ] **Step 2: Write `review-engine/package.json`**

Dependencies: `ai`, `ollama-ai-provider`, `@ai-sdk/anthropic`, `zod`.
Dev dependencies: `typescript`, `tsx`, `vitest`, `@types/node`.
Scripts: `complete`, `due`, `review` each run `tsx src/cli.ts <command>` with `"complete": "tsx src/cli.ts complete"` etc., plus `"test"` and `"typecheck"` as above.

- [ ] **Step 3: Write `review-engine/tsconfig.json`**

Target ES2022, module NodeNext, strict true, no emit (tsx handles execution).

- [ ] **Step 4: Write `review-engine/.env.example`**

Document `TEACH_REVIEW_PROVIDER` (default `ollama`), `TEACH_REVIEW_MODEL` (default `llama3.1`), `OLLAMA_BASE_URL` (default `http://localhost:11434`), `ANTHROPIC_API_KEY` (only needed if provider is `anthropic`).

- [ ] **Step 5: Write `review-engine/.gitignore`**

Ignore `node_modules/`, `data/state.json`, `.env`.

- [ ] **Step 6: Write a smoke test, `review-engine/tests/smoke.test.ts`**

```typescript
import { describe, it, expect } from 'vitest'

describe('toolchain smoke test', () => {
  it('runs', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 7: Install dependencies and run the smoke test**

Run: `cd review-engine && npm install && npm test`
Expected: the smoke test passes.

- [ ] **Step 8: Commit**

```bash
git add review-engine
git commit -m "chore: scaffold review-engine package"
```

---

## Task 2: State Module

**Files:**
- Create: `review-engine/src/state.ts`
- Test: `review-engine/tests/state.test.ts`

**Interfaces:**
- Consumes: nothing beyond Node's `fs`/`path`.
- Produces (used by Tasks 5 and 6):
  - `type GradeResult = { score: number; verdict: 'pass' | 'fail'; gaps: string[] }`
  - `type Tailoring = { angle: string; difficulty: 'easier' | 'same' | 'harder'; nextPrompt: string }`
  - `type ReviewSlot = { dueAt: string; status: 'scheduled' | 'done'; explanation?: string; grade?: GradeResult; gradedAt?: string; tailoring?: Tailoring }`
  - `type LessonReviewRecord = { lessonId: string; conceptSummary: string; completedAt: string; review1: ReviewSlot; review2: ReviewSlot; outcome?: 'mastered' | 'needs-reteach' }`
  - `type ReviewState = LessonReviewRecord[]`
  - `loadState(path: string): ReviewState` — returns `[]` if the file doesn't exist.
  - `saveState(path: string, state: ReviewState): void` — atomic (temp file + rename).
  - `registerLesson(state: ReviewState, lessonId: string, conceptSummary: string, completedAt: Date): ReviewState` — throws `Error` if `lessonId` already present; sets `review1.dueAt` to `completedAt + 1 day` (ISO string), `review1.status`/`review2.status` to `'scheduled'`, `review2.dueAt` to `''` (unset until review 1 runs).
  - `findDue(state: ReviewState, now: Date): Array<{ lessonId: string; reviewNumber: 1 | 2 }>` — entries whose next `scheduled` slot's `dueAt <= now`.
  - `getRecord(state: ReviewState, lessonId: string): LessonReviewRecord | undefined`

- [ ] **Step 1: Write the failing tests**

```typescript
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadState, saveState, registerLesson, findDue, getRecord } from '../src/state'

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- state`
Expected: FAIL — `src/state.ts` doesn't exist yet.

- [ ] **Step 3: Implement `review-engine/src/state.ts`**

Implement the types and functions listed in Interfaces above. `saveState` writes to `${path}.tmp` then `fs.renameSync`s over `path`. `findDue` checks `review1` first (if `status === 'scheduled'`), then `review2` (only if `review1.status === 'done'` and `review2.dueAt` is a non-empty ISO string).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- state`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add review-engine/src/state.ts review-engine/tests/state.test.ts
git commit -m "feat: add review state persistence module"
```

---

## Task 3: Model/Provider Resolution

**Files:**
- Create: `review-engine/src/model.ts`
- Test: `review-engine/tests/model.test.ts`

**Interfaces:**
- Consumes: nothing beyond `process.env`-shaped input (passed explicitly, not read globally, so it's testable).
- Produces (used by Task 6's `review` command):
  - `type ModelConfig = { provider: 'ollama'; model: string; baseURL: string } | { provider: 'anthropic'; model: string }`
  - `resolveModelConfig(env: Record<string, string | undefined>): ModelConfig` — pure, no I/O.
  - `createModel(config: ModelConfig): LanguageModel` — thin wrapper around `ollama-ai-provider` / `@ai-sdk/anthropic`; not unit tested (it only forwards to SDK constructors), but must type-check.

- [ ] **Step 1: Write the failing tests**

```typescript
import { describe, it, expect } from 'vitest'
import { resolveModelConfig } from '../src/model'

describe('resolveModelConfig', () => {
  it('defaults to ollama/llama3.1/localhost when env is empty', () => {
    expect(resolveModelConfig({})).toEqual({
      provider: 'ollama',
      model: 'llama3.1',
      baseURL: 'http://localhost:11434',
    })
  })

  it('respects TEACH_REVIEW_MODEL and OLLAMA_BASE_URL overrides', () => {
    expect(resolveModelConfig({
      TEACH_REVIEW_MODEL: 'qwen2.5',
      OLLAMA_BASE_URL: 'http://localhost:9999',
    })).toEqual({
      provider: 'ollama',
      model: 'qwen2.5',
      baseURL: 'http://localhost:9999',
    })
  })

  it('switches to anthropic when TEACH_REVIEW_PROVIDER is set', () => {
    expect(resolveModelConfig({
      TEACH_REVIEW_PROVIDER: 'anthropic',
      TEACH_REVIEW_MODEL: 'claude-sonnet-5-5',
    })).toEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
    })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- model`
Expected: FAIL — `src/model.ts` doesn't exist yet.

- [ ] **Step 3: Implement `review-engine/src/model.ts`**

`resolveModelConfig` reads `TEACH_REVIEW_PROVIDER` (default `'ollama'`), `TEACH_REVIEW_MODEL` (default `'llama3.1'` for ollama, `'claude-sonnet-5-5'` for anthropic), and for ollama, `OLLAMA_BASE_URL` (default `'http://localhost:11434'`). `createModel` imports `ollama` from `ollama-ai-provider` and `anthropic` from `@ai-sdk/anthropic`, branching on `config.provider` — check each package's installed type definitions for its exact factory signature before wiring this up, since provider APIs can differ across SDK versions.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- model`
Expected: PASS

- [ ] **Step 5: Typecheck `createModel` compiles**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add review-engine/src/model.ts review-engine/tests/model.test.ts
git commit -m "feat: add swappable model provider resolution"
```

---

## Task 4: Tool Definitions and the Interval Guardrail

**Files:**
- Create: `review-engine/src/tools.ts`
- Test: `review-engine/tests/tools.test.ts`

**Interfaces:**
- Consumes: `zod`, `tool` from `ai`.
- Produces (used by Task 5):
  - `gradeExplanationParameters: z.ZodObject<...>` — `{ score: z.number().int().min(1).max(5), verdict: z.enum(['pass', 'fail']), gaps: z.array(z.string()) }`
  - `scheduleNextReviewParameters: z.ZodObject<...>` — `{ nextIntervalDays: z.number().int().min(1).max(14), angle: z.string(), difficulty: z.enum(['easier', 'same', 'harder']), nextPrompt: z.string() }`
  - `buildGradeExplanationTool(): Tool` — `execute` is a pass-through (Zod already bounds `score` to 1–5; nothing to clamp).
  - `buildScheduleNextReviewTool(): Tool` — `execute` clamps `nextIntervalDays` into `[3, 5]` with `Math.min(Math.max(value, 3), 5)` before returning.

- [ ] **Step 1: Write the failing tests**

```typescript
import { describe, it, expect } from 'vitest'
import { buildGradeExplanationTool, buildScheduleNextReviewTool } from '../src/tools'

describe('buildGradeExplanationTool', () => {
  it('passes a valid grade through unchanged', async () => {
    const tool = buildGradeExplanationTool()
    const result = await tool.execute!({ score: 3, verdict: 'pass', gaps: ['timing'] }, {} as any)
    expect(result).toEqual({ score: 3, verdict: 'pass', gaps: ['timing'] })
  })
})

describe('buildScheduleNextReviewTool', () => {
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- tools`
Expected: FAIL — `src/tools.ts` doesn't exist yet.

- [ ] **Step 3: Implement `review-engine/src/tools.ts`**

Define the two Zod schemas and the two `tool({ description, inputSchema, execute })` builders per the Interfaces block above. Descriptions should name what each tool grades/decides, per Lesson 4's distinct-description lesson.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- tools`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add review-engine/src/tools.ts review-engine/tests/tools.test.ts
git commit -m "feat: add grading/scheduling tools with interval guardrail"
```

---

## Task 5: Review Loop (Model Orchestration)

**Files:**
- Create: `review-engine/src/reviewLoop.ts`
- Test: `review-engine/tests/reviewLoop.test.ts`

**Interfaces:**
- Consumes: `buildGradeExplanationTool`/`buildScheduleNextReviewTool` from Task 4's `tools.ts`; a `LanguageModel` (shape from Task 3's `createModel`); `generateText`/`stepCountIs` from `ai`.
- Produces (used by Task 6):
  - `type ReviewLoopResult = { reviewNumber: 1; grade: GradeResult; schedule: Tailoring & { nextIntervalDays: number } } | { reviewNumber: 2; grade: GradeResult; outcome: 'mastered' | 'needs-reteach' }` (`GradeResult`/`Tailoring` imported from `state.ts`)
  - `runReviewLoop(opts: { model: LanguageModel; conceptSummary: string; explanation: string; reviewNumber: 1 | 2 }): Promise<ReviewLoopResult>`
  - Mastery threshold constant: `const MASTERY_THRESHOLD = 4` (exported, so Task 6/future tuning doesn't hunt for a magic number).

- [ ] **Step 1: Write the failing tests, mocking the model boundary**

```typescript
import { describe, it, expect, vi } from 'vitest'
import { runReviewLoop } from '../src/reviewLoop'

vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>()
  return { ...actual, generateText: vi.fn() }
})
import { generateText } from 'ai'

// These mocks match the AI SDK v5 GenerateTextResult shape, where a
// forced tool call's execute() output lands in `result.toolResults[0].output`.
// If the installed `ai` version differs, adjust these mocks (and the
// matching read in reviewLoop.ts's Step 3) to its actual field names —
// check `node_modules/ai`'s type definitions first.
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- reviewLoop`
Expected: FAIL — `src/reviewLoop.ts` doesn't exist yet.

- [ ] **Step 3: Implement `review-engine/src/reviewLoop.ts`**

Calls `generateText` with `stopWhen: stepCountIs(2)`, `tools: { gradeExplanation: buildGradeExplanationTool(), scheduleNextReview: buildScheduleNextReviewTool() }`. First call forces `toolChoice: { type: 'tool', toolName: 'gradeExplanation' }`; reads the grade result from `result.toolResults[0].output` (check `node_modules/ai`'s type definitions and adjust this read if the installed version's shape differs from the mocks above). If `reviewNumber === 1`, makes a second `generateText` call (same conversation/messages plus the grade result) with `toolChoice` forced to `scheduleNextReview`, reads its output the same way, and returns `{ reviewNumber: 1, grade, schedule }`. If `reviewNumber === 2`, skips the second call and returns `{ reviewNumber: 2, grade, outcome: grade.score >= MASTERY_THRESHOLD ? 'mastered' : 'needs-reteach' }`. Do not wrap either `generateText` call in try/catch here — let a thrown error (network failure, tool-schema validation failure) propagate uncaught, so Task 6 can catch it at the command boundary per the Failure handling constraint.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- reviewLoop`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add review-engine/src/reviewLoop.ts review-engine/tests/reviewLoop.test.ts
git commit -m "feat: add two-step grade/schedule review loop"
```

---

## Task 6: CLI Commands

**Files:**
- Create: `review-engine/src/io.ts`
- Create: `review-engine/src/commands/complete.ts`
- Create: `review-engine/src/commands/due.ts`
- Create: `review-engine/src/commands/review.ts`
- Create: `review-engine/src/cli.ts`
- Test: `review-engine/tests/commands/complete.test.ts`
- Test: `review-engine/tests/commands/due.test.ts`
- Test: `review-engine/tests/commands/review.test.ts`

**Interfaces:**
- Consumes: `loadState`/`saveState`/`registerLesson`/`findDue`/`getRecord` (Task 2); `resolveModelConfig`/`createModel` (Task 3); `runReviewLoop` (Task 5).
- Produces: `src/io.ts` exports `promptStdin(question: string): Promise<string>` (real `readline/promises` implementation) — commands accept an optional injected prompt function for testing, defaulting to `promptStdin`.
- `cli.ts` is the package's single entry point (`src/cli.ts`), dispatching `process.argv[2]` to `runComplete`/`runDue`/`runReview`.

- [ ] **Step 1: Write the failing tests**

```typescript
// tests/commands/complete.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runComplete } from '../../src/commands/complete'
import { loadState } from '../../src/state'

describe('runComplete', () => {
  it('registers a lesson and warns (but still registers) when no matching lesson file exists', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const lessonsDir = path.join(dir, 'lessons') // deliberately empty
    const warnings: string[] = []
    runComplete({
      args: ['--lesson', '0099-missing', '--concept', 'Explain Y'],
      statePath,
      lessonsDir,
      now: new Date('2026-01-01T00:00:00.000Z'),
      warn: (msg) => warnings.push(msg),
    })
    const state = loadState(statePath)
    expect(state[0].lessonId).toBe('0099-missing')
    expect(warnings.some((w) => w.includes('0099-missing'))).toBe(true)
  })

  it('rejects a duplicate lessonId', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const run = () => runComplete({
      args: ['--lesson', 'dup', '--concept', 'Explain Z'],
      statePath,
      lessonsDir: dir,
      now: new Date(),
      warn: () => {},
    })
    run()
    expect(run).toThrow()
  })
})
```

```typescript
// tests/commands/due.test.ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { registerLesson, saveState } from '../../src/state'
import { runDue } from '../../src/commands/due'

describe('runDue', () => {
  it('logs due lessons and skips ones not yet due', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const due = registerLesson([], 'due-lesson', 'X', new Date('2020-01-01T00:00:00.000Z'))
    const notDue = registerLesson([], 'not-due-lesson', 'Y', new Date('2099-01-01T00:00:00.000Z'))
    saveState(statePath, [...due, ...notDue])

    const lines: string[] = []
    runDue({ statePath, now: new Date('2026-01-01T00:00:00.000Z'), log: (msg) => lines.push(msg) })

    expect(lines.some((l) => l.includes('due-lesson'))).toBe(true)
    expect(lines.some((l) => l.includes('not-due-lesson'))).toBe(false)
  })

  it('logs nothing when state.json does not exist yet', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-'))
    const statePath = path.join(dir, 'state.json')
    const lines: string[] = []
    runDue({ statePath, now: new Date(), log: (msg) => lines.push(msg) })
    expect(lines).toEqual([])
  })
})
```

```typescript
// tests/commands/review.test.ts
import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { registerLesson, saveState, loadState } from '../../src/state'
import { runReview } from '../../src/commands/review'

vi.mock('../../src/reviewLoop', () => ({
  runReviewLoop: vi.fn().mockResolvedValue({
    reviewNumber: 1,
    grade: { score: 4, verdict: 'pass', gaps: [] },
    schedule: { nextIntervalDays: 4, angle: 'x', difficulty: 'same', nextPrompt: 'Explain again' },
  }),
}))
import { runReviewLoop } from '../../src/reviewLoop'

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
    expect(state[0].review2.dueAt).toBe('2026-01-05T00:00:00.000Z')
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- commands`
Expected: FAIL — the command modules don't exist yet.

- [ ] **Step 3: Implement `review-engine/src/io.ts`, `src/commands/{complete,due,review}.ts`, and `src/cli.ts`**

- `runComplete({ args, statePath, lessonsDir, now, warn })`: parses `--lesson`/`--concept` from `args` by hand (simple flag scan — no CLI-parsing dependency needed for two flags); loads state; calls `warn(...)` if `path.join(lessonsDir, `${lessonId}.html`)` doesn't exist (checked via `existsSync`), but still proceeds; calls `registerLesson` (which throws on duplicate — let it propagate); saves state; prints a confirmation.
- `runDue({ statePath, now, log })`: loads state, calls `findDue`, and `log(...)`s each `{ lessonId, reviewNumber }` as a line.
- `runReview({ args, statePath, now, model, prompt })`: parses `--lesson`; loads state; gets the record via `getRecord`; determines which slot (`review1` or `review2`) is next; throws `Error('lesson not due yet')` if that slot's `dueAt > now`; throws `Error('review already completed')` if that slot's `status === 'done'`; shows the right prompt (`conceptSummary` for review 1, `review1.tailoring?.nextPrompt` for review 2) by calling the injected `prompt(...)`; calls `runReviewLoop`; on success, writes `explanation`, `grade`, `gradedAt` into the slot and marks it `done`; for review 1's result, writes `review2.dueAt = now + clamped nextIntervalDays` and `review1.tailoring` (reusing the field name `tailoring` on review1 to carry what review2 will use, per the state schema in Task 2); for review 2's result, writes `outcome`; saves state; prints a recap. Any thrown error (from `runReviewLoop` or elsewhere) must propagate *before* any `saveState` call — the function's one `saveState` call is the last statement, so a thrown error upstream guarantees no partial write.
- `src/cli.ts`: reads `process.argv[2]` as the command, forwards the remaining argv plus real defaults (`statePath: path.join(__dirname, '../data/state.json')`, `lessonsDir: path.join(__dirname, '../../lessons')`, `now: new Date()`, `model: createModel(resolveModelConfig(process.env))`, `prompt: promptStdin`, `warn: console.warn`, `log: console.log`) to the matching `run*` function; prints the error message and exits non-zero on a thrown error.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- commands`
Expected: PASS

- [ ] **Step 5: Full suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add review-engine/src review-engine/tests
git commit -m "feat: wire complete/due/review CLI commands"
```

---

## Task 7: Manual End-to-End Verification Against Real Ollama

**Files:** none (verification only — no code changes).

**Interfaces:**
- Consumes: the full CLI from Tasks 1–6, and the `llama3.1` model already pulled locally.

- [ ] **Step 1: Confirm Ollama is serving the model**

Run: `ollama list`
Expected: `llama3.1` appears in the list.

- [ ] **Step 2: Register a real lesson**

Run: `cd review-engine && npm run complete -- --lesson 0006-workflow-or-agent --concept "Explain the two-question test for choosing between a workflow and an agent"`
Expected: confirmation printed; `data/state.json` contains the new record with `review1.dueAt` one day from now.

- [ ] **Step 3: Confirm it does not show up as due yet**

Run: `npm run due`
Expected: no output (or an explicit "nothing due" line) for `0006-workflow-or-agent`.

- [ ] **Step 4: Force a due review for manual testing**

Hand-edit `data/state.json`, setting `0006-workflow-or-agent`'s `review1.dueAt` to a past timestamp.

- [ ] **Step 5: Run the review against the real model**

Run: `npm run review -- --lesson 0006-workflow-or-agent`
Type a real free-text self-explanation at the prompt.
Expected: a grade and a review-2 schedule print to the console; `data/state.json` shows `review1.status: 'done'`, a populated `grade`, and `review2.dueAt` between 3 and 5 days out.

- [ ] **Step 6: Confirm the guardrail held even against a real model's output**

Inspect `data/state.json`'s `review2.dueAt` directly: confirm the gap from `review1.gradedAt` is between 3 and 5 days, regardless of what `llama3.1` actually returned for `nextIntervalDays`.

- [ ] **Step 7: Record the outcome**

If anything in steps 2–6 didn't match expectations, note it as a follow-up — this step is a checkpoint, not a blocker to fix inline.
