# LLM/GPT Agents Resources

## Knowledge

- [Anthropic: "Building Effective Agents"](https://www.anthropic.com/engineering/building-effective-agents)
  The foundational text on this topic. Draws on dozens of real production builds to distinguish *workflows* (fixed code paths) from *agents* (the model directs its own path), and introduces the "augmented LLM" building block plus composable patterns (prompt chaining, routing, orchestrator-worker, evaluator-optimizer). Use for: the core mental model of what an agent actually is, and when *not* to build one.
- [OpenAI: "A Practical Guide to Building Agents" (PDF)](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)
  Product/engineering-oriented complement to the Anthropic piece. Covers when to build an agent at all, agent design foundations, orchestration, and guardrails. Use for: a second framing of the same core ideas, and for guardrail design specifically.
- [Anthropic Claude Agent SDK — TypeScript docs](https://code.claude.com/docs/en/agent-sdk/overview)
  A library that runs the agent loop for you inside your own Node process — tool use via MCP, permissions, hooks, subagents, file checkpointing. Use for: a production-grade agent loop you don't have to hand-roll.
- [Vercel AI SDK — Tools & Tool Calling](https://ai-sdk.dev/docs) and [Agents](https://vercel.com/docs/agents)
  The TypeScript-native way to hand-roll an agent loop: tools defined with Zod schemas, the loop controlled by `stopWhen`, and a `ToolLoopAgent` class in newer versions. Use for: hands-on exercises building the loop yourself before reaching for a heavier SDK.

## Wisdom (Communities)

- Anthropic Discord
  Use for: Claude-specific agent-building questions, SDK issues, real-time troubleshooting.
- [r/AI_Agents](https://reddit.com/r/AI_Agents)
  Use for: broader, framework-agnostic agent-building discussion and critique.
- Latent Space (community/podcast)
  Use for: staying current on applied LLM-engineering trends once the fundamentals are solid.

## Gaps

- No single authoritative source yet on TypeScript-specific production guardrail patterns (rate limiting, cost caps, runaway-loop detection). Revisit once Dom starts building something real and hits this wall.
