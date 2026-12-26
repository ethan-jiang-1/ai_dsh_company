---
name: pev-verification
description: Use when verifying any simulation (tools/sim/), headless multi-process or multi-container run, live-LLM E2E, or opaque stateful environment operation — runs Planner-Executor-Validator (P-E-V) blind trace verification so Executor and Validator never see each other and correctness is proved strictly from raw facts, state, and logs.
---

# P-E-V 盲验纪律：只靠事实和日志证明模拟结果

适用：重型模拟（[`tools/sim/`](../../../tools/sim/README.md)）、多容器/多进程 headless 运行、真模型协作 E2E、备份恢复/密钥轮换/发布安装等不透明运行态验收。
与静态防线互补：代码与 diff 盲审归 [policy.md §P5](../../../docs/policy.md#p5-自主优先协议)（`interrogate`）；运行态结果真伪归本 skill。日常秒级 keyless 门禁（`pnpm verify` / `pnpm test`）直接跑，不套本流程（守 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑)）。

## 核心铁律

1. **自报不算证据**：执行者的总结、「ALL PASS」横幅、口头转述零证明力；结论只能由第三方从**原始物理痕迹**独立反推。
2. **三角色零重叠、互不相识**：Executor（Subagent 1）做完即退并由 Planner 立即 `kill`；之后才新建零上下文 Validator（Subagent 2）。两者物理上从未同时存活。
3. **一次性 Nonce + 时间窗 + 洁净树锚点**：运行前生成一次性 `Nonce` 与 UTC 时间窗，并在 Manifest 中记录 `gitHead`/`gitDirty`；终提交验收证据须满足 `gitDirty=false`。
4. **只交坐标，禁交结论**：Executor 只交付纯坐标 **Trace Manifest v2**（零 `passed`/`verdict`/自述/密钥）；Planner 只传预定的《基线验收合同》+ `Nonce` + 纯坐标，禁转述执行结果。
5. **机械取证归工具，语义盲审归 Validator**：确定性事实抽取走 [`inspect.ts`](../../../tools/sim/deploy/inspect.ts)，三方防串通审计走 [`pev-audit.ts`](../../../tools/sim/pev-audit.ts)；Validator 专注抽查原始命令、语义真值（是否答对/越权/编造）与异常观察。
6. **默认隔离冷启，清场权归 P**：`pnpm deploy:sim` 默认起独立 `company-s4-sim-<slug>`（0 卷冷启，零污染日常栈）；验毕由 Planner 决定是否 `--cleanup <manifest>` 拆除。

## 三角色分工

| 角色 | 载体 | 输入 | 唯一产出 | 禁令 |
|---|---|---|---|---|
| **P · Planner** | Main Agent | 用户目标、基线合同 | 《验收合同》、`Nonce`、时间窗、`pev-audit.ts` 审计与清场 | 禁向 V 转述 E 结论；禁自签通过 |
| **E · Executor** | 独立 Subagent（完后即 `kill`） | 执行命令、`Nonce`、`--manifest` | 隔离活体现场 + 纯坐标 Trace Manifest v2 | 禁验前拆栈；禁写结论；禁改仓 |
| **V · Validator** | 全新 Subagent（E 死后新建） | 基线合同、`Nonce`、时间窗、纯坐标 | 逐条 `PASS/FAIL` + `inspect.ts` 摘要与独立抽查 + 语义审查 + 观察 | 禁改仓；禁写 DB/容器；禁凭转述放行 |

## 标准五步 SOP

1. **定合同与 Nonce（P）**：基于主题基线合同（如 [`sim/deploy/README.md`](../../../tools/sim/deploy/README.md) `B1`–`B7`）按本次改动追加增量命题，生成 `Nonce`（`pev-YYYYMMDD-<hex>`），记 UTC `T_START`。
2. **执行并留现场（P → E）**：派 Executor 实跑隔离模拟（`pnpm deploy:sim --seats all --live-llm --nonce <nonce> --manifest runtime/tmp/pev-manifest-<nonce>.json`），仅返退出码与 Manifest 路径；退出后立即 `kill` Executor，记 `T_END` 并核 `git status` 未变。
3. **剥离叙事，派发独立盲验（P → V）**：确认 Manifest 中立后新建 Validator，**只传**：① 合同 `B1`–`B7`(+增量)；② `Nonce` 与 `[T_START, T_END]`；③ Manifest 路径；④ 只读取证合同。
4. **机械快照 + 独立抽查 + 语义审查（V）**：
   - 跑只读取证快照器：`pnpm exec tsx tools/sim/deploy/inspect.ts --manifest <manifest> --window-start <T_START> --window-end <T_END>`；
   - **独立直查**：至少手跑 2 条绕开 `inspect.ts` 的原始只读命令（如 `docker inspect` / 只读 SQLite / 内存解 `.jsonl.zstd`），防工具盲区或假绿；
   - **语义与异常审查**：逐字审 `semanticExcerpts`（答复口径、非终局标识、零越权/编造），并把观察项明确拆为 **阻塞（`FAIL`）** 与 **非阻塞结构观察（记账）**。
5. **机械防串通审计、裁决与闭环（P）**：
   - 跑机械审计器：`pnpm exec tsx tools/sim/pev-audit.ts --planner <P> --executor <E> --validator <V> --manifest <manifest>`（开发未提交树演练才许显式 `--allow-dirty`，不可作终提交洁净证据）。
   - 全 `PASS` → 出具最终报告并按需 `pnpm deploy:sim --cleanup <manifest>` 拆除隔离栈。
   - 有 `FAIL`/`INCONCLUSIVE` → 换新 `Nonce` 重派新 E；**硬上限 2 轮回炉**，超限即停报人（守 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑)）。

## 交付物格式

- **Trace Manifest v2（E 产）**：纯坐标——`schemaVersion: 2`、`mode`、`composeProject`、`containerPrefix`、`networkName`、`ports`、`nonce`、`startedAt`/`finishedAt`、`gitHead`/`gitDirty`/`gitDirtyCount`、容器/卷/IP、Hub 与会话路径；零 `passed`/`verdict`/密钥。
- **Validator 取证报告（V 产）**：逐条表（`编号 | 验收命题 | 判定 | 证据来源(inspect/直查) | 原始摘录(含 Nonce/时间戳)`）+ 语义审查结论 + 分级异常观察（阻塞 / 非阻塞）+ `VERDICT: PASS|FAIL`。
- **最终验真报告（P 产）**：① `pev-audit.ts` 原样防串通证明表（SHA-256、时间线、只读与通信隔离、洁净锚点）；② Validator 矩阵与结构观察；③ 复核/清场命令。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy.md §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
- [ ] 使用主题基线合同（含增量命题）、一次性 `Nonce` 与 `[T_START, T_END]`。
- [ ] Validator 已跑 `inspect.ts`、≥2 条独立直查与语义审查，观察项已区分阻塞/非阻塞。
- [ ] `pev-audit.ts` 全项 `PASS`（终提交证据须 `gitDirty=false`），隔离栈已交接或 `--cleanup` 拆除；回炉 ≤ 2 轮。

## 指针（别复述）

静态盲审 = [policy.md §P5](../../../docs/policy.md#p5-自主优先协议) · 轻任务 = [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑) · 模拟专区 = [tools/sim/README.md](../../../tools/sim/README.md) · 基线合同 = [tools/sim/deploy/README.md](../../../tools/sim/deploy/README.md) · 收尾 = [close-out-definition](../close-out-definition/SKILL.md)。
