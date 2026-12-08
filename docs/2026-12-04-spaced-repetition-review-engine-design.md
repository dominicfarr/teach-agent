# Spaced-Repetition Review Engine — Design

## Intent and why

Dom's mission (`MISSION.md`) calls for shipping a real, running agent in
TypeScript/Node, not just conceptual fluency. Lessons 1–6 covered every
foundational concept on the mission's "Success looks like" list. This
project is the first real task to run through that knowledge end to end.

The specific thing to build: a teaching agent that recreates — in its own
implementation, not by copying files — what the `teach` Claude Code skill
does (mission-grounded lessons, resource-backed knowledge, learning
records, ZPD-aware sequencing), extended with a capability `teach` doesn't
have: spaced-repetition review sessions after a lesson, at ~1 day and
~3–5 days out, where the model decides how to tailor the second review
based on a graded free-text self-explanation from the first.

This document scopes **phase 1 only**: the review engine. Recreating the
lesson-authoring half of `teach` as code is deferred to phase 2.

## Goals

- A standalone TypeScript/Node CLI, in this repo, that:
  - registers a completed lesson for spaced review
  - tells Dom which reviews are due
  - runs a review session: collects a free-text self-explanation, grades
    it with the model, and has the model decide the next review's timing
    (clamped to the 3–5 day window) and what angle/difficulty to use
  - persists state across runs
- The review-and-tailor step is a genuine multi-step agent loop (not a
  single prompt), using the same primitives Lessons 2–5 taught: Zod tool
  schemas, a `stopWhen`-bounded loop, explicit `toolChoice`, and
  guardrails that don't trust the model's raw output.
- Topic-agnostic: works for any lesson, not just one hardcoded example.

## Non-goals (v1)

- Recreating lesson authoring (resource research, HTML generation,
  learning-record writing) as code — phase 2.
- Pretty HTML output for review sessions — console I/O only for now.
- Scheduling/notifications (cron, reminders) — Dom runs `due` himself.
- More than two review sessions per lesson, or re-entering the review
  cycle after review 2.
- Multi-user, auth, or any deployment concern.

## Anti-goals

- Silently trusting a model-chosen interval outside 1 day / 3–5 days —
  the guardrail must clamp or reject, never pass it through.
- Grading that's so lenient it always passes — the self-explanation
  signal has to be able to actually fail, or the tailoring step is inert.
- Hardcoding any lesson's content into the engine itself.

## Constraints

- TypeScript/Node, matching the mission's preferred stack.
- Short, hands-on, buildable in a few focused sessions.
- Reuses concepts already taught rather than introducing new unrelated
  ones (no new framework concepts beyond what's needed).

## Approaches considered

1. **Review-engine first** (chosen): build only the new, agent-shaped
   piece — treat existing lessons/learning records as given input, add a
   small CLI backed by a real tool-calling loop, state in a plain JSON
   file. Smallest footprint, ships fast, directly exercises everything
   taught so far.
2. **Full recreation**: also rebuild lesson authoring as code. Deferred —
   it's mostly workflow-shaped and already covered by hand in Lessons
   1–6; doing it now would delay reaching the genuinely new part.
3. **Freeform prompt, no tools**: one open-ended prompt instead of
   discrete tools. Rejected — throws away the tool-schema/guardrail
   skills that are the actual point, and can't cleanly enforce the
   interval guardrail.

## Decided

- **Location**: new subdirectory `review-engine/` inside
  `/Users/dom/teach-agent/`, with its own `package.json` — this repo
  isn't a git repo yet, so the design doc and code live here as plain
  files rather than a committed spec; Dom can `git init` later if wanted.
- **Runtime**: Node + TypeScript, run directly via `tsx` (no build step
  needed for a CLI this size).
- **LLM SDK**: Vercel AI SDK (`ai` + `@ai-sdk/anthropic`) — the same
  `generateText` / `stopWhen` / `toolChoice` / Zod-tool shape used in
  Lessons 2–5, not the Claude Agent SDK (that's for a different kind of
  host-process agent, and would introduce unrelated concepts).
- **State**: single JSON file, `review-engine/data/state.json`. Each
  entry: `{ lessonId, conceptSummary, completedAt, review1: { dueAt,
  status, explanation?, grade?, gradedAt? }, review2: { dueAt, status,
  explanation?, grade?, tailoring?, gradedAt? }, outcome? }`.
- **Registering a lesson**: `npm run complete -- --lesson <id> --concept
  "<prompt the next self-explanation should answer>"`. Dom supplies the
  concept prompt by hand at completion time — no attempt to auto-extract
  it from arbitrary lesson HTML/markdown; that parsing isn't worth it for
  one short prompt he already knows how to write.
- **Checking what's due**: `npm run due` lists lesson ids whose next
  review's `dueAt` is now or in the past. Read-only, no side effects.
- **Loop mechanics (resolved from builder check)**: one model, one
  conversation, two possible steps — there is no separate "grading call."
  `gradeExplanation` and `scheduleNextReview` are forced tool calls whose
  arguments *are* the model's own structured judgment; each tool's
  `execute()` only validates/clamps that output (a guardrail), it never
  recomputes the grade itself. This is the same forced-`toolChoice`,
  `stopWhen`-bounded pattern as Lessons 2–5, just chained: step 1's
  tool result is fed back into context before step 2's forced call.
  `stopWhen: stepCountIs(2)` — tight to the actual max (grade, then
  schedule), not padded.
- **Running a review**: `npm run review -- --lesson <id>`. Flow:
  1. Refuse if no review is due for that lesson yet (`dueAt` in the
     future) — guardrail against running a review early. A review run
     late is accepted as-is; there's no tolerance window to compute
     either way, so there's nothing to get wrong here.
  2. Show the prompt to answer: for review 1, `conceptSummary`; for
     review 2, the `nextPrompt` that review 1's `scheduleNextReview`
     call generated (falling back to `conceptSummary` if absent).
  3. Prompt on stdin for the free-text self-explanation.
  4. Step 1, forced `gradeExplanation(conceptSummary, explanation,
     reviewNumber) -> { score: 1-5, verdict, gaps: string[] }`.
  5. If `reviewNumber === 1`: step 2, forced `scheduleNextReview(score,
     verdict, gaps) -> { nextIntervalDays, angle, difficulty, nextPrompt
     }` — `nextPrompt` is the actual question review 2 will show, so
     tailoring has somewhere to land without a third LLM call. Guardrail
     clamps `nextIntervalDays` into `[3, 5]` server-side regardless of
     what the model returned. `review2.dueAt` is set to *this review's
     completion time* + the clamped interval (spacing counts from the
     actual last recall, not from the original lesson — the standard
     spaced-repetition convention, and it keeps the math sane if review 1
     ran late).
     If `reviewNumber === 2`: no second step; `score >= 4` (of 5) maps to
     outcome `mastered`, anything lower to `needs-reteach`. This threshold
     is a tuning knob, not a firm requirement — easy to adjust once Dom's
     seen it in practice.
  6. Print a short recap (grade, gaps, next review's date and focus, or
     final outcome) and persist to `state.json`.
- **Outcome after review 2**: recorded as `mastered` or `needs-reteach`
  per the threshold above; the lesson then exits the review cycle
  (matches "final sessions," not an open-ended SRS system). Review 1's
  score never changes *whether* review 2 happens, only its angle,
  difficulty, exact day, and prompt — the result tailors how, not
  whether, matching the brief.
- **Failure handling**: a failed API call or a tool-schema validation
  failure aborts the review with a printed error and writes nothing to
  `state.json` — no partial state. State writes go through write-to-temp
  then rename, so a crash mid-write can't corrupt the file.
- **Duplicate `complete`**: registering a `lessonId` that's already in
  `state.json` is rejected with an error, not silently overwritten —
  keeps accidental double-runs from losing review history.
- **Model/credentials**: provider is swappable, not hardcoded, via
  `TEACH_REVIEW_PROVIDER` (`ollama` | `anthropic`) and `TEACH_REVIEW_MODEL`.
  Defaults to `ollama` for the testing phase — free, local, no API key —
  using the `ollama-ai-provider` package against `http://localhost:11434`
  (overridable via `OLLAMA_BASE_URL`), default model `llama3.1`, chosen
  because it's one of the Ollama models with real tool-calling support;
  both forced tool calls in this design depend on that. Requires Ollama
  running locally with that model pulled (`ollama pull llama3.1`) — a
  setup step for Dom, not something the code can do for him. Switching to
  `anthropic` later (e.g. `claude-sonnet-5-5` via `ANTHROPIC_API_KEY`) is
  a one-line env change, not a code change — the AI SDK's provider
  abstraction is exactly what makes that swap free.

## Left to the builder (me, next)

- Exact Zod schemas and prompt wording for `gradeExplanation` and
  `scheduleNextReview`.
- Exact CLI argument parsing approach (hand-rolled vs. a tiny parser lib).
- Exact console output formatting for the recap.
- Test/fixture approach for exercising the loop without burning real API
  calls on every run.
