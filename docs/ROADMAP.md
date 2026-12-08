# Roadmap

How `teach-agent` gets from today's standalone CLI to the product
described in `MISSION.md`. Built in phases; each phase ships something
that runs and is usable on its own — no phase depends on a future one to
be worth having.

## Phase 1 — review-engine (done)

Spaced-repetition scheduling and grading, as a standalone CLI
(`review-engine/`). After a lesson, schedules two follow-up reviews; an
LLM grades a learner's free-text explanation and tailors the next
review's difficulty and timing. State is a single local JSON file. See
`review-engine/README.md` and
`docs/specs/2026-12-04-spaced-repetition-review-engine-design.md`.

## Phase 2 — lesson authoring (next)

An agent writes and adapts lesson content itself. Today's
`lessons/*.html` are hand-written; this phase replaces that with an
authoring agent that can produce a lesson and — informed by
review-engine's gap data — adjust what it writes next to what a specific
learner actually struggled with.

## Phase 3 — unified flow

Wire Phase 1 and Phase 2 together into one coherent loop: author a lesson
→ deliver it → schedule and run its reviews → feed the gaps back into
what gets authored next. Today these are two disconnected pieces —
review-engine never reads a lesson's content, and lesson files are
hand-authored. This phase is what actually closes that loop.

## Phase 4 — real delivery

Move from a local CLI with a single JSON state file to something actually
"online": persistent accounts, a teacher/student role split, hosted
rather than run from a terminal. With progress tracking, and general saas
features for such a product.

## Future phases (after Phase 4, in no particular order)

- Fine-tuning or training models
- Production-scale deployment and observability topics

## Modularity principle

Each phase above must stand on its own as working software before the
next one starts. review-engine is the proof: it's useful as a
spaced-repetition tool even with hand-written, unread lesson files
behind it. A phase that only makes sense once a later phase exists is
scoped wrong.
