# Manual test cases

Ready-made `--concept` summaries and example explanations for manually
exercising the review loop's grading and tailoring, without having to
improvise content each session. Each case is independent — pick one, run
through the [README's manual walkthrough](../../README.md#manual-walkthrough),
and paste the explanation when `review` prompts you.

These exercise the actual input surface of `review-engine` (the concept
string and your typed explanation) — see the README for why lesson HTML
files don't.

## Case 1: clean pass

```bash
npm run complete -- --lesson test-pass --concept "Explain the two-question test for choosing between a workflow and an agent"
```

Explanation to paste at the review prompt:

> The first question is whether the steps are known in advance. If you can
> write down the sequence of actions ahead of time, it's a workflow — code
> decides what happens next. The second question is whether the task needs
> the model to decide its own next step based on what it finds along the
> way, like how many search results to look at before answering. If the
> model needs to decide, not just execute, it's an agent. Workflows are
> cheaper and more predictable; agents are better suited to open-ended
> problems where the right number of steps isn't known upfront.

Expected: a strong pass (score 4-5), few or no gaps, and — since this is
review 1 — a harder angle with a longer interval in the recap.

## Case 2: clear fail

```bash
npm run complete -- --lesson test-fail --concept "Explain what guardrails are for in an agent loop"
```

Explanation to paste at the review prompt:

> Guardrails are basically error handling — if a tool call throws, you
> catch the exception and retry it a few times until it works.

Expected: a fail (low score), with gaps pointing out that this describes
retry logic, not guardrails — guardrails validate or constrain what the
model is allowed to do (inputs, outputs, side effects) before/around
execution, not just handle transient failures. If this is review 1, expect
an easier angle with a shorter interval in the recap.

## Case 3: borderline

```bash
npm run complete -- --lesson test-borderline --concept "Explain what an agent is"
```

Explanation to paste at the review prompt:

> An agent is a program that uses an LLM to decide what to do, and it can
> call tools to get things done instead of just replying with text.

Expected: a partial/borderline grade — directionally correct but thin
(doesn't mention the loop structure, i.e. that the model observes results
and decides a *next* step, not just a single tool call). Useful for
checking the model doesn't default to "same" difficulty/interval on a
non-clear-cut case — see the steering guidance in `src/tools.ts`.
