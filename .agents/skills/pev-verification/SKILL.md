---
name: pev-verification
description: Use when verifying any simulation (tools/sim/), headless multi-process or multi-container run, live-LLM E2E, or opaque stateful environment operation — runs Planner-Executor-Validator (P-E-V) blind trace verification so Executor and Validator never see each other and correctness is proved strictly from raw facts, state, and logs.
---

# P-E-V 盲验纪律：只靠事实和日志证明模拟结果

适用：重型模拟（[`tools/sim/`](../../../tools/sim/README.md)）、多容器/多进程 headless 运行、真模型协作 E2E、备份恢复/密钥轮换/发布安装等不透明运行态验收。
与静态防线互补：代码与 diff 盲审归 [policy.md §P5](../../../docs/policy.md#p5-自主优先协议)（`interrogate`）；运行态结果真伪归本 skill。日常秒级 keyless 门禁（`pnpm verify` / `pnpm test`）直接跑，不套本流程（守 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑)）。

## 核心铁律

1. **自报不算证据**：执行者的总结、「ALL PASS」横幅、口头转述零证明力；结论只能由第三方从**原始物理痕迹**（在盘文件、SQLite、`.jsonl.zstd` 会话日志、活体容器/进程与网络实态）独立反推。
2. **三角色零重叠、互不相识**：Executor（Subagent 1）做完即退并由 Planner 立即 `kill` 终止；之后才新建全新 Validator（Subagent 2，零 Executor 上下文）。两者从未同时存活，物理上不可能通信。
3. **一次性 Nonce + 时间窗防旧态假绿**：持久化卷与数据库会保留历史记录。Planner 运行前生成一次性 `Nonce` 与 UTC 起跑时间窗；Validator 必须在**原始痕迹**里核验到**本次 `Nonce` 且时间落于本次窗口内**，否则判 `FAIL`。
4. **只交坐标，禁交结论（防传话污染）**：Executor 退出时只交付纯坐标 **Trace Manifest**（容器/卷/会话 ID、DB 与日志路径、时间戳），零 `passed`/`verdict`/自述叙事；Planner 只把预定的《验收合同》+ `Nonce` + 纯坐标交给 Validator，禁转述执行结果。
5. **留现场归 E，清场权归 P**：Executor 默认保留活体现场至 Validator 签收或人类验看；清场（`stack.ts down`、删 `runtime/tmp/` 临时清单）由 Planner 统一决定。

## 三角色分工

| 角色 | 载体 | 输入 | 唯一产出 | 禁令 |
|---|---|---|---|---|
| **P · Planner** | Main Agent | 用户目标、合同 | 《验收合同》、`Nonce`、时间窗、防串通核验、终判与清场 | 禁向 V 转述 E 结论；禁自签通过 |
| **E · Executor** | 独立 Subagent（做完即 `kill`） | 执行命令、`Nonce`、`--manifest` 路径 | 客观现场 + 纯坐标 Trace Manifest | 禁验前拆栈毁迹；禁写通过证明；禁改仓 |
| **V · Validator** | 全新独立 Subagent（E 死后新建） | 《验收合同》、`Nonce`、时间窗、纯坐标 | 逐条 `PASS/FAIL/INCONCLUSIVE` + 只读命令与原始摘录 | 禁改仓；禁写 DB/容器；禁凭转述放行 |

> **工具权限**：纯文件取证优先用只读 `research` 子代理；查活体 Docker 容器（需访问本机 Docker socket）时派受只读取证合同约束的独立子代理（仅执行 `docker ps/inspect/top/exec`、SQLite `{ readOnly: true }` 等非变更查询；本机 Docker socket 环境变量兜底见 [sim/deploy/README.md](../../../tools/sim/deploy/README.md) §五），Planner 事后核对 `git status` 未变更。

## 标准五步 SOP

1. **定合同与 Nonce（P）**：写编号《验收合同》（每条均为可证伪事实命题），生成一次性 `Nonce`（`pev-YYYYMMDD-<hex>`），记 UTC 起跑时间。
2. **执行并留现场（P → E）**：派 Executor 实跑（如 `pnpm deploy:sim --seats all --live-llm --nonce <nonce> --manifest runtime/tmp/pev-manifest-<nonce>.json`），保留现场，仅返退出码与 Manifest 路径；退出后 Planner 立即 `kill` Executor 并快照 `git status`。
3. **剥离叙事，派发独立盲验（P → V）**：核对 Manifest 零结论字段后，新建 Validator，**只传**：①《验收合同》；② `Nonce` 与 UTC 时间窗；③ Manifest 路径；④ 只读取证铁律。
4. **原始取证与反推（V）**：逐条独立执行只读命令，核验 `Nonce`、时间窗、隔离边界与内容真值，按下方格式报原始命令与摘录；缺证据或对不上 `Nonce` 即判 `FAIL`/`INCONCLUSIVE`。
5. **防串通审计、裁决与闭环（P）**：核验四项：① `git status` 零变动；② 每条 `PASS` 有原始命令+摘录；③ **三 Agent 防串通自证**——核对 3 份独立 `conversationId` 与在盘 `transcript.jsonl`（E `kill` 严格早于 V 创建、零互认 ID、两子代理 `send_message` 仅发给 P、V 转录零出现 E 战报、两子代理零 `write_file`/`edit_file`）；④ 全项 `PASS`。
   - 全 `PASS` → 出具最终验真报告（含三 Agent 防串通证明 + 原始痕迹矩阵 + 复核命令）并收口。
   - 有 `FAIL`/`INCONCLUSIVE` → 带取证缺陷单换新 `Nonce` 重派新 E；**硬上限 2 轮回炉**，超限即停报人（守 [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑)）。

## 交付物格式

- **Trace Manifest（E 产，推荐 `runtime/tmp/pev-manifest-<nonce>.json`）**：仅坐标——`schemaVersion`、`nonce`、`startedAt`、`finishedAt`、`gitHead`、镜像/容器/卷/IP、DB 与日志路径；零 `passed`/`verdict`/`summary`、零密钥。
- **Validator 取证报告（V 产）**：逐条表（`编号 | 验收命题 | 判定 | 只读命令 | 原始摘录(含 Nonce/时间戳)`）+ 异常观察 + `VERDICT: PASS|FAIL`。
- **最终验真报告（P 产）**：① 三 Agent 独立性与防串通表（3 份 `conversationId`、`transcript.jsonl` 路径、E/V 冻结终态 SHA-256 与 P 审计快照时刻行数/SHA-256、时间线、各子代理首轮目的、`send_message` 接收方与零互认核验）；② Validator 原样验真矩阵与异常观察；③ 现场复核命令。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy.md §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
- [ ] Planner 运行前已定死《验收合同》、一次性 `Nonce` 与时间窗。
- [ ] Executor 在 Validator 创建前已退出并 `kill`（生命周期零重叠），最终报告附 3 份 `transcript.jsonl` 防串通证据。
- [ ] Validator 每条 `PASS` 均附只读命令与原始摘录，且核验到本次 `Nonce` 与时间窗。
- [ ] Planner 已确认 `git status` 零改动，并按需交接或清场；回炉 ≤ 2 轮。

## 指针（别复述）

静态 diff 盲审 = [policy.md §P5](../../../docs/policy.md#p5-自主优先协议) · 轻任务预算 = [policy.md §P3](../../../docs/policy.md#p3-自动化只许是轻任务硬上限不许无限跑) · 证据纪律 = [testing.md §3](../../../docs/testing.md#3-证据纪律dsh-教义的本仓投影) · 模拟专区 = [tools/sim/README.md](../../../tools/sim/README.md) · 收尾 = [close-out-definition](../close-out-definition/SKILL.md)。
