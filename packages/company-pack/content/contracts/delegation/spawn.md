# Company delegation · spawn (`subagent` / named delegation)

- Use named rows (`vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`) whenever a **real role preset** is needed, and generic `subagent` for **1–2 independent execution tasks**.
- A spawn child is **fresh**: it cannot see this conversation. The prompt must be self-contained — goal, output shape, available tools/source coordinates, boundary (what not to do / how to report failure).
- The child's composition is pinned by the tool row's `agentPreset`; for a narrow execution surface, pin `worker` (default) or `worker-orchestrator`.
- **Name uniqueness**: every spawned child gets a name unique across the root session (`DUPLICATE_AGENT_NAME` on reuse). To revise or follow up with an existing child, use `send_message({ agent: '<name>', message })` (include the previous draft path); for a new independent motion in the same root session, check `list_agents()` and pass `<role>-<short-slug>`.
- The final draft arrives via **completion notice**; do not `bash sleep` poll files, and never expect task-board mutations alone to wake `wait_agent`. After dispatch, do other work; if none, **end this round** and let the completion notice open a new round.
