# Mission

## Why

Two goals, pursued as one project:

1. **Product**: build a real online teaching tool — a teacher/student flow that
   takes a learner through 10-20 lessons on a subject, using spaced
   repetition, "desirable difficulty", and other techniques that strengthen
   understanding and retention. Agents sit at the center of it: the coach,
   the teacher, and the educational scientist that build the steps to make
   any student a success in the subject they want to learn.
2. **Personal**: Dom wants to learn to build agents professionally — tool
   use, multi-step loops, structured schemas, guardrails — by building (1)
   for real rather than through isolated exercises. The existing lessons
   (about agent development itself) are the project's own first subject
   matter: Dom learns agents by building a thing that teaches agents.

These aren't two projects sharing a repo. The product is the vehicle for
the learning, and the learning is what keeps the product honest rather
than a toy.

## Success looks like

- Can explain, precisely, what distinguishes an "agent" from a single LLM
  completion call or a fixed workflow
- Can build a minimal agent loop in TypeScript/Node: call a model, let it
  choose and run a tool, feed the result back, repeat until done
- Can define tools with structured schemas (e.g. Zod) that a model can call
  reliably
- Can choose between a simple workflow pattern and a full autonomous agent
  loop for a given problem, and justify the choice
- Can apply basic guardrails (max steps, input validation, error handling)
  so an agent fails safely instead of running away
- A learner can go through a real subject's lesson arc end-to-end — taught,
  reviewed, and retained — without Dom hand-holding the process
- Each phase of the build (see `ROADMAP.md`) ships something that actually
  runs, not a partial piece waiting on a later phase

## Constraints

- Short sessions only — each lesson or work session should be a quick,
  complete win, not a deep dive
- Experienced developer — skip basic programming/TypeScript syntax
  explanations
- TypeScript/Node is the preferred stack for all hands-on exercises
- Build in phases, each one usable on its own (see `ROADMAP.md`) — no
  big-bang rewrite

## Out of scope

- Exhaustive agent-framework comparison (LangChain vs. CrewAI vs. …) — lean
  on fundamentals plus one practical SDK (Vercel AI SDK / Claude Agent SDK)
  unless Dom asks otherwise

## See also

- `ROADMAP.md` — the phased build plan toward the product vision
- `RESOURCES.md` — where the agent-development knowledge comes from
- `NOTES.md` — how Dom personally likes to learn
