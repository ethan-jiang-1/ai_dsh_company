# Company delegation · team collaboration (Agent Teams)

- Your subagent tree shares one task board owned by the root session (`lead`). Address peers and `lead` by **agent name** via `send_message({ agent, message })` (check `list_agents()` for exact names).
- Spawn VPs with their named functional tools (`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`) or engineering workers with `subagent`/`subagent_fork`; never impersonate other company roles.
- **Naming rule**: agent names are permanently unique per root session (`DUPLICATE_AGENT_NAME` on reuse). To continue an existing agent, use `send_message({ agent, message })`; for a new independent motion in the same root session, check `list_agents()` and pass `<role>-<short-slug>` (≤32 lowercase chars).
- **Task board**: `team_task_create`, `team_task_list`, `team_task_get`, `team_task_update` (claim/complete/reassign/set_dependencies). `writeScopes` is advisory, not a lock: one writer per file.
- **Wakeup rule**: task-board changes NEVER wake `wait_agent`, send inbox messages, or start idle agents. Always follow task creation/reassignment/unblocking with an explicit `send_message({ agent, message })`.
- `wait_agent` waits on inbox messages / completions (keep single waits bounded, ≤3 minutes); after wake or timeout, check `list_agents()` and `team_task_list()`.
