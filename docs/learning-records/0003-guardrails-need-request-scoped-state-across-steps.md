# Diagnoses guardrails that must span multiple steps of one agent loop

Given a `transferFunds` tool with a $10,000 per-call cap, Dom correctly diagnosed (with one directional hint toward "multiple calls in one loop") that the check was per-call, not cumulative — a model could bypass it via several smaller transfers within the same [[0005-guardrails|Lesson 05]] step budget. Dom then asked the right follow-up unprompted: *where* should the running total live so it spans the loop's steps.

**Why it matters:** this is a step up from writing a correct guardrail (Lesson 05) to reasoning about guardrail *state* across a multi-step loop — a distinction most people miss even after learning the loop mechanics in [[0003-wiring-the-loop]]. Dom also immediately understood the module-scope-vs-request-scope distinction (a shared module-level counter leaks across unrelated users; a counter closed over inside the per-request handler doesn't) without needing it re-explained after one example.

**Implication:** future lessons on state, memory, or multi-user agents can assume this scoping intuition is already in place — no need to re-derive "where does shared state live" from scratch.
