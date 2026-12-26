# Agent Note: 运行态模拟与无头验证内化为 P-E-V 盲验纪律

Status: implemented

> Owns: `.agents/skills/pev-verification/SKILL.md`
> Pin: `tests/tools/deploy-sim.spec.ts`
> Supersedes: 无
> （其中运行态默认复用共享栈、手工取证与手工防串通审计口径已被 [2026-12-26-pev-paved-road-tools-and-isolated-sim.md](./2026-12-26-pev-paved-road-tools-and-isolated-sim.md) 部分取代）

## 问题

既有 [破壁盲审机制](./2026-12-23-deterministic-bug-escape-and-interrogate-review.md) 已将静态代码与 diff 审查和作者上下文隔离，但 `tools/sim/` 等重型多容器模拟与 headless 真模型 E2E 仍存在运行态盲区：执行者在同一上下文中拉起进程、解读输出并宣称通过，既容易在持久化卷/数据库里误把历史旧记录当成本次成功，又无法让维护者仅凭事实和日志独立确认模拟结果成立。

## 决定

将运行态模拟验证纪律内化为 **Planner–Executor–Validator（P-E-V）盲验协议**，落于 [pev-verification](../../../.agents/skills/pev-verification/SKILL.md) 并在 [policy.md §P5](../../../docs/policy.md#p5-自主优先协议)、[close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) 与 [tools/sim/README.md](../../../tools/sim/README.md) 挂单跳指针：

1. **三角色上下文隔离与防串通自证**：Planner（Main Agent）运行前定死《验收合同》与一次性 `Nonce` + 起跑时间窗；Executor（Subagent 1）负责执行与保留现场，完成后立即退出并由 Planner `kill` 终止；随后才拉起独立 Validator（Subagent 2，零 Executor 历史上下文）只凭原始状态与日志独立反推；最终报告必须附三份在盘 `transcript.jsonl` 的独立 `conversationId`、零重叠生命周期、`send_message` 接收方与首轮目的核验，将作弊与串通空间压至最低。
2. **只交坐标、禁交结论**：为 `tools/sim/deploy/run.ts` 与纯逻辑模块 `tools/lib/dev/deploy-sim.ts` 增加 `--nonce <id>` 与 `--manifest <file>`，使 Executor 交付零 `passed`/`verdict`/自述叙事的纯坐标 Trace Manifest JSON，同时把 `Nonce` 真实贯通至 CEO 会话日志、Hub SQLite 与 CFO 代班会话及收件箱，杜绝传话污染与旧态假绿。
3. **保留现场与轻任务边界**：Executor 默认保留活体现场至 Validator 签收，清场权归 Planner；回炉上限 2 轮（每轮换新 `Nonce`）；秒级确定性 keyless 单测与 `pnpm verify` 豁免 P-E-V，守住 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑) 轻任务预算。

## 备选方案

- **仅在 `tools/sim/deploy/run.ts` 内把日志打印更详细，仍由执行者自己汇报**：同一上下文仍可选择性摘录或自圆其说，无法证明「脱离执行者叙事、仅凭原始日志与磁盘态也能推出正确结论」，故否。
- **把所有日常 `pnpm test` / `pnpm verify` 也强制走三角色 P-E-V**：确定性本地单测与静态门禁本就由退出码与单测断言机械锁定，套三代理只会成倍放大耗时与 token 成本，违背 §P3，故否。
- **新建第 59 道结构门禁拦截运行态验证**：触犯 `policy.md §P2` 门禁总数封顶（`MAX_GATES = 58`），且跨代理运行态盲验的载体是 skill SOP + 工具原生 `--nonce`/`--manifest` 契约，不必增门禁，故否。

## 后果

- **买到**：重型模拟与 headless 运行态拥有可复用的无上下文取证规矩；`deploy:sim` 原生支持一次性挑战串与零结论坐标清单，任何独立 Validator 仅凭容器、卷、SQLite 与 `.jsonl.zstd` 会话日志即可完成真伪反推。
- **付出**：重型模拟验收多出一次独立 Validator 子代理调用，并需在验毕前保留活体容器现场；活体容器取证需在只读取证合同下访问本机 Docker socket，由 Planner 事后核对 `git status` 未变更兜底。
- **未覆盖边界**：本规矩靠 skill 协议与 `--nonce`/`--manifest` 坐标契约约束，未对每次会话是否实际调用两枚子代理建立硬门禁（与 `policy.md §P7` 的过程型规则一致）。

## 验证

- 参数解析、安全字符集 fail-closed 与零结论 Trace Manifest 契约：[deploy-sim.spec.ts](../../../tests/tools/deploy-sim.spec.ts)（缺失 `--nonce`/`--manifest` 值、非法字符、或清单混入 `passed`/`verdict`/`PASS` 时即红）。
- Skill 字节上限（≤ `8192B`）、YAML frontmatter、`policy.md` 预算与所有活链接可达：`pnpm verify`（`doc-budget`、`company-root-carriers`、`notes-format`、`notes-tree`、`retired-path`）与 [live-pointer-paths.spec.ts](../../../tests/repo/docs/live-pointer-paths.spec.ts)。
- 端到端真容器与真模型实证：通过真实 Planner → Executor（`pnpm deploy:sim --seats all --live-llm --nonce ... --manifest ...`）→ 独立 Validator 只读盲验闭环完成实演验证。
