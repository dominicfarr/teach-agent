# review-engine

A standalone CLI that adds spaced-repetition review to a lesson: after you
finish a lesson, it schedules two follow-up check-ins where you explain the
concept back in your own words, and an LLM grades the explanation and
tailors the next one. This is Phase 1 of a larger project (see
`../docs/specs/2026-12-04-spaced-repetition-review-engine-design.md`) — it
only handles the review cycle, not lesson authoring.

## How it works

Each lesson goes through two reviews after you complete it:

```
complete  ──1 day──▶  review 1  ──3-5 days──▶  review 2  ──▶  outcome
(register)            (grade +                 (grade +       (mastered /
                        tailor review 2)          final verdict) needs-reteach)
```

- **`complete`** registers a lesson. `review1` is scheduled for exactly 1 day
  later.
- **`due`** lists which lessons have a review ready right now.
- **`review`** runs whichever review is due: it shows you a prompt, you type
  a free-text explanation, and the model grades it.
  - **Review 1**: the model grades your explanation (score 1-5, pass/fail,
    specific gaps), then — in a second, separate model call — decides
    review 2's timing and shape: how many days until it, which angle to
    approach the concept from, whether it should be easier/same/harder, and
    the exact prompt to ask next time. The interval it picks is **always
    clamped to 3-5 days**, no matter what the model proposes.
  - **Review 2**: the model grades your explanation again. A score of 4 or
    5 (out of 5) records the lesson as `mastered`; anything lower records
    `needs-reteach`. Either way, this is the lesson's last review — nothing
    else gets scheduled after it.

The model is told to use both the difficulty and the interval to actually
reinforce learning: after a fail it should pick an easier angle targeting
your specific gaps and a shorter interval (closer to 3 days); after a strong
pass it should pick a harder angle and a longer interval (closer to 5 days).
This is guidance baked into the tool description the model sees
(`src/tools.ts`), not a hard rule — it's the model's judgment call each time.

All state lives in one file, `data/state.json` (gitignored — it's your local
review history, not something to commit). It's a JSON array, one entry per
lesson:

```jsonc
{
  "lessonId": "0006-workflow-or-agent",
  "conceptSummary": "Explain the two-question test for choosing between a workflow and an agent",
  "completedAt": "2026-12-05T00:34:10.048Z",
  "review1": {
    "dueAt": "2026-12-06T00:34:10.048Z",
    "status": "done",              // "scheduled" until the review runs
    "explanation": "...",          // what you typed
    "grade": { "score": 5, "verdict": "pass", "gaps": [] },
    "gradedAt": "2026-12-06T01:08:26.047Z",
    "tailoring": { "angle": "...", "difficulty": "same", "nextPrompt": "..." }
  },
  "review2": {
    "dueAt": "2026-12-09T01:08:26.047Z", // set once review1 finishes; "" until then
    "status": "scheduled"
  }
  // "outcome": "mastered" | "needs-reteach"  — appears once review2 is done
}
```

## Before you run it

1. **Install dependencies**: `npm install` (once, or again after a fresh
   checkout — `node_modules/` is gitignored).
2. **A model provider must be reachable.** The default is local Ollama:
   - Ollama must be running (`ollama serve`, or already running in the
     background) and have the model pulled: `ollama pull llama3.1`.
   - Check with `ollama list` — `llama3.1` should appear.
3. **Configuration is optional** — everything defaults to local Ollama with
   no setup. To change it, copy `.env.example` to `.env` and edit it; `.env`
   is loaded automatically if present (`.gitignore`'d, never commit it).
   - To switch to Anthropic, you must change **two** values together:
     `TEACH_REVIEW_PROVIDER=anthropic` *and* `TEACH_REVIEW_MODEL` to a real
     Anthropic model id (e.g. `claude-sonnet-5-5`) — leaving the model
     var pointed at an Ollama model name while switching the provider will
     fail. You'll also need `ANTHROPIC_API_KEY` set.
   - An unrecognized `TEACH_REVIEW_PROVIDER` value throws immediately at
     startup rather than silently falling back to Ollama.
4. **A real lesson file is not required.** `complete --lesson <id>` checks
   for `../lessons/<id>.html` (the main project's lessons folder) and
   registers the lesson either way — if the file's missing, it just prints
   a warning. Useful for testing with a made-up lesson id.

## Manual walkthrough

All commands run from this directory (`review-engine/`). For ready-made
concept/explanation pairs to paste in (a clean pass, a clear fail, a
borderline case) instead of improvising your own, see
[`tests/fixtures/manual-test-cases.md`](tests/fixtures/manual-test-cases.md).

```bash
# 1. Register a lesson — review1 gets scheduled for +1 day from now
npm run complete -- --lesson my-test-lesson --concept "Explain the two-question test for choosing between a workflow and an agent"

# 2. Confirm it's not due yet — prints nothing
npm run due

# 3. Force it due, so you don't have to wait a day: open data/state.json
#    and change review1.dueAt to a past timestamp, e.g.
#    "2020-01-01T00:00:00.000Z"

# 4. Confirm it now shows up
npm run due
# -> my-test-lesson review1

# 5. Run the review — type a real explanation when prompted
npm run review -- --lesson my-test-lesson

# 6. Inspect what got persisted
cat data/state.json
```

To exercise review 2 without waiting 3-5 real days, repeat steps 3-4 but
edit `review2.dueAt` instead, then run `npm run review -- --lesson
my-test-lesson` again.

When you're done testing, delete `data/state.json` (or the whole `data/`
directory) to reset — it's gitignored, so this never shows up as a change.

## Reading the output

**`due`** prints one line per due review: `<lessonId> review<N>`. No output
means nothing is due.

**`review`**, after it succeeds, prints a short recap:

```
Review 1 recorded for my-test-lesson: fail (score 1).
Gaps: there is no mention of blue; green and brown are not primary colours
Next review due 2026-12-08T04:04:30.936Z (angle: ..., difficulty: easier).
```

or, on a review-2 run:

```
Review 2 recorded for my-test-lesson: pass (score 5).
Final outcome: mastered.
```

- The **verdict/score** line is the grade for *this* review.
- **Gaps** are the specific things your explanation got wrong or missed —
  only printed if there are any.
- After review 1: the **next review** line tells you review 2's date and
  how it'll be tailored (angle + difficulty).
- After review 2: **Final outcome** is the end state for the lesson — the
  review cycle is over either way.

## Things that can go wrong (and are expected)

- **`Model response did not contain a call to the required tool '...'`**
  or **`...its input was schema-rejected (invalid tool input): ...`** — a
  real but known limitation of small local models like `llama3.1`: roughly
  10-20% of calls either ignore the forced tool entirely or return a value
  outside what's allowed (e.g. an interval outside 1-14 days). **Nothing is
  written to `state.json` when this happens** — state is only saved after
  the whole review succeeds — so it's always safe to just run the same
  `review` command again.
- **`Lesson not due yet: <id>`** — the relevant review's `dueAt` is still in
  the future. Either wait, or hand-edit `data/state.json` as in the
  walkthrough above.
- **`Review already completed: <id>`** — that review slot is already
  `done`; nothing re-runs after review 2 finishes.
- **`Lesson already registered: <id>`** — `complete` refuses to register
  the same lesson id twice.
- **`Invalid TEACH_REVIEW_PROVIDER: '...'`** — check `.env`'s
  `TEACH_REVIEW_PROVIDER` is exactly `ollama` or `anthropic`.
