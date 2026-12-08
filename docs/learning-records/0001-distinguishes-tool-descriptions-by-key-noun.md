# Fixes ambiguous tool descriptions by naming the distinguishing noun

Given two tools with near-synonym descriptions ("Get information about a user" / "Get details about a user"), Dom's fix was "Get user Profile" / "Get user Activity" — correctly identifying that the problem is a missing distinguishing *keyword* tied to what each tool actually returns, not a lack of words. This confirms the core idea from [Lesson 04](../lessons/0004-choosing-between-tools.html) (description distinctness drives tool selection) landed on the first try.

**Implication:** future lessons can build on "distinct description = name the thing that's actually different" without re-teaching it. Still worth nudging toward slightly richer descriptions (what's returned, not just a one-word label) when an edge case could plausibly fall into either tool — Dom's fix was terse enough that an ambiguous edge case ("last login time": profile fact or activity event?) could still trip it up.
