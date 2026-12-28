---
name: pev-verification
description: Use when verifying tools/sim/ simulations, headless multi-process/container runs, live-LLM E2E, or opaque stateful ops — runs Planner-Executor-Validator (P-E-V) blind trace verification from raw facts, state, and logs.
---

# P-E-V 盲验纪律

适用：[`tools/sim/`](../../../tools/sim/README.md) 模拟、多容器/多进程 headless、真模型协作 E2E、备份恢复/密钥轮换/发布安装等不透明运行态验收。
边界：代码/diff 盲审走 [policy.md §P5](../../../docs/policy.md#p5-自主优先协议)（`interrogate`）；日常 keyless 门禁（`pnpm verify` / `pnpm test`）直跑，不套本流程（守 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑)）。

## 核心铁律

1. **自报不算证据**：执行总结、`ALL PASS`、口头转述零证明力；结论只从原始物理痕迹反推。
2. **零重叠隔离**：E 做完即由 P `kill`，之后才新建零上下文 V。
3. **一次性 Nonce + 时间窗 + 洁净锚点**：预生 `Nonce`（`pev-YYYYMMDD-<hex>`）与 UTC `[T_START, T_END]`；Manifest 记 `gitHead`/`gitDirty`，终提交证据须 `gitDirty=false`。
4. **只交坐标，禁交结论**：E 仅产纯坐标 Trace Manifest v2（零 `passed`/`verdict`/自述/密钥）；P 只向 V 传合同 + `Nonce` + 时间窗 + 纯坐标。
5. **机械取证归工具，语义归 V**：快照走 [`inspect.ts`](../../../tools/sim/deploy/inspect.ts)，防串通审计走 [`pev-audit.ts`](../../../tools/sim/pev-audit.ts)；V 专注独立直查、语义真值与异常分级。
6. **默认隔离冷启**：`pnpm deploy:sim` 默认起 `company-s4-sim-<slug>`（0 卷冷启，零污染日常栈）；清场权归 P（`--cleanup <manifest>`）。

## 三角色分工

| 角色 | 载体 | 输入 | 唯一产出 | 禁令 |
|---|---|---|---|---|
| **P · Planner** | Main Agent | 用户目标、基线合同 | 合同、`Nonce`、时间窗、`pev-audit.ts` 审计与清场 | 禁转述 E 结论；禁自签通过 |
| **E · Executor** | 独立 Subagent（完即 `kill`） | 命令、`Nonce`、`--manifest` | 隔离现场 + Trace Manifest v2 | 禁验前拆栈；禁写结论；禁改仓 |
| **V · Validator** | 全新 Subagent（E 死后建） | 合同、`Nonce`、时间窗、纯坐标 | 逐条 `PASS/FAIL` + `inspect.ts`/直查 + 语义审查 + 观察 | 禁改仓；禁写 DB/容器；禁凭转述放行 |

## 五步 SOP

1. **定合同与 Nonce（P）**：基于主题合同（如 [`sim/deploy/README.md`](../../../tools/sim/deploy/README.md) `B1`–`B7`）追加增量命题，生成 `Nonce` 并记 `T_START`。
2. **执行留现场（P → E）**：跑 `pnpm deploy:sim --seats all --live-llm --nonce <nonce> --manifest runtime/tmp/pev-manifest-<nonce>.json`；E 仅返退出码与 Manifest 路径，完即 `kill` E、记 `T_END`、核 `git status` 未变。
3. **派发盲验（P → V）**：确认 Manifest 中立后新建 V，仅传：① `B1`–`B7`(+增量)；② `Nonce` + `[T_START, T_END]`；③ Manifest 路径；④ 只读取证合同。
4. **取证与审查（V）**：
   - `pnpm exec tsx tools/sim/deploy/inspect.ts --manifest <manifest> --window-start <T_START> --window-end <T_END>`
   - **≥2 条独立直查**：绕开 `inspect.ts` 手跑原始只读命令（如 `docker inspect` / 只读 SQLite / 内存解 `.jsonl.zstd`），防工具盲区或假绿。
   - 逐字审 `semanticExcerpts`（口径、非终局标识、零越权/编造），观察项拆为**阻塞（`FAIL`）**与**非阻塞结构观察**。
5. **防串通审计与闭环（P）**：
   - `pnpm exec tsx tools/sim/pev-audit.ts --planner <P> --executor <E> --validator <V> --manifest <manifest>`（开发演练才许 `--allow-dirty`，不可作终提交洁净证据）。
   - 全 `PASS` → 出具终报告，按需 `pnpm deploy:sim --cleanup <manifest>`。
   - `FAIL`/`INCONCLUSIVE` → 换新 `Nonce` 重派新 E；**上限 2 轮**，超限停报人（§P3）。

## 交付物格式

- **Trace Manifest v2（E）**：`schemaVersion: 2`、`mode`、`composeProject`、`containerPrefix`、`networkName`、`ports`、`nonce`、`startedAt`/`finishedAt`、`gitHead`/`gitDirty`/`gitDirtyCount`、容器/卷/IP、Hub 与会话路径（零 `passed`/`verdict`/密钥）。
- **Validator 报告（V）**：表头 `编号 | 验收命题 | 判定 | 证据来源(inspect/直查) | 原始摘录(含 Nonce/时间戳)` + 语义结论 + 阻塞/非阻塞观察 + `VERDICT: PASS|FAIL`。
- **最终报告（P）**：① `pev-audit.ts` 原样防串通表（SHA-256、时间线、只读/通信隔离、洁净锚点）；② V 矩阵与观察；③ 复核/清场命令。

## 完成判据

- [ ] 遵守 [policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)。
- [ ] 已定合同、`Nonce`、`[T_START, T_END]`；E 在 V 创建前已 `kill`。
- [ ] V 完成 `inspect.ts`、≥2 条独立直查、语义审查及阻塞/非阻塞分级。
- [ ] `pev-audit.ts` 全 `PASS`（终提交 `gitDirty=false`），隔离栈已交接或 `--cleanup`；回炉 ≤ 2 轮。

## 指针

[policy.md §P5](../../../docs/policy.md#p5-自主优先协议) · [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑) · [tools/sim/README.md](../../../tools/sim/README.md) · [tools/sim/deploy/README.md](../../../tools/sim/deploy/README.md) · [close-out-definition](../close-out-definition/SKILL.md)
