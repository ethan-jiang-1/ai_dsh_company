# 开发环：一个变更从意图到收尾的操作手册

> 什么时候读：开工前定任务与授权（§1）、实施中选检查（§2）、收尾交证据（§5）——其余章节按改动面查。
> 性质：指南层——「怎么操作」的展开与查表处；纪律压缩版在根 [AGENTS.md](../../AGENTS.md)。机制权威以 `vendor/dsh/` 钉住基线为准（基线版本唯一家 = 根 `AGENTS.md` §vendor 簿记）。

## 0. 开发环导航

| 需要做什么 | 唯一详细位置 |
|---|---|
| 选择任务、判断授权与 Plan Mode | §1 |
| 实施、验证、交接 | §2；验证触发条件 = [tests/README §验证分层与预算](../../tests/README.md) |
| 排查运行问题 | [run-ops.md §2](./run-ops.md#2-调试阶梯组合层--会话层不跳层)（组合层→会话层阶梯） |
| 写新代码前的四问 | §3 |
| 插拔与装法速查 | [bootstrap §插拔速查](./bootstrap.md) |
| 升级环与发布 | [release.md](../contracts/release.md)（程序唯一家） |
| 双 home 与双 DSH | [run-ops.md §1](./run-ops.md#1-运行环境双-home-与双-dsh-隔离) |
| 环境引导 | [bootstrap.md](./bootstrap.md) |
| 驱动 Web 面会话（RPC） | [web-rpc 指南](./web-rpc.md) |
| 门禁分层与测试预算 | §4 + [tests/README §验证分层与预算](../../tests/README.md) |
| 自动化轻任务纪律 | [policy.md](../policy.md)（P3） |
| 工具态与越界写入 | [policy.md](../policy.md)（P4） |
| 更新 Notes 与收尾队列项 | §5 |
| 自主优先协议与语义审 | [policy.md](../policy.md)（P5） |

## 1. 任务入口与交接

**本仓交接（条目制，无队列层）**：条目默认由新对话上下文接手，按入口分支行动：

1. **明确任务**：按用户目标与授权进入对应 owner，不从任务源另取任务。
2. **继续下一条**：读任务源——`notes/proposed/` 中带「批准：」标记的 RFC，以及用户在本轮明确点名的工作。问题卡（含 `待落地`）与已归档材料不是任务源；无已批 RFC 或用户点名时报告后停止。**用户让你从卡里挑 = 先列候选 + 请示；不自行开工。**唯一例外 = 缺陷卡 `修复就绪` 自授权通道（材料性与自授权边界唯一家 = [policy.md §P1-B](../policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）。
3. **恢复未完成项**：读原工作记录，核对相关合同、未提交 diff 与必要现场，从已证实缺口继续。若恢复的是 `_backlog/` 问题推敲，先读该区章程、问题卡和内部作业手册（`_backlog/README.md`、`_backlog/issues/README.md`、`_backlog/methods/README.md`）；卡片状态或结论不扩大用户授权。

- **四类常设规则** = [policy.md §P1](../policy.md)。
- **最小样例**：改 `presets/ceo/agent.cordis.yml` → `pnpm test tests/presets` → `source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts` → `tsx checks/lanes/ui-scene.entry.ts --isolated --expected` → `pnpm verify`。

## 2. 执行链：从授权到有证据交接

§1 负责选任务、授权和解决事实冲突；这里从目标、owner 与验收明确后开始：

1. **定切片（先核契约、查 ADR + 陌生域原型 + 拍数据形态）**：立卡或修边界前查 `docs/contracts/`（核心 `implemented/` 与 `rejected/` 禁区）并跑 `pnpm notes:for <path>`（整批变更跑 `pnpm notes:for-diff`），改删符号前 `git grep` 清零。陌生域允许在 `runtime/tmp/` 跑 ≤10min 一次性 scratch prototype（丢弃代码）→ 带真实形态进 Plan Mode。跨层变更写码前主控先拍两套互斥 `named data shape`；UI/UX 按单动作垂直拆片（不以裸行数/文件数作硬指标）。
2. **最窄实施与精简派活**：机制先红测、行为先立场景；派子代理以 `kickoff bar` 为全部 bar（禁私加仪式，可逆细节自决，仅遇 4 类不可逆决策暂停：破坏性契约/数据变更、外部不可逆副作用、权限/安全边界调整、目标歧义）。每条新边界须同提交配红→绿用例。[vendor/dsh/ 绝对只读](../policy.md#p0-绝对铁律严禁改动-vendordsh)。
3. **选证据（三档反馈环）**：L0 内环 `vitest <文件>` + `pnpm verify --only <id> --fail-fast`（`<5s`）→ L1 切片环跑受影响 tsconfig/目录/门禁（`~15s`）→ L2 波末才跑全量 `typecheck && lint && dup && test:checks && verify` + 真实入口（[tests/README](../../tests/README.md)）；跨模块重构先在 `runtime/tmp/` 跑通原型再派盲审；收口按 [close-out-definition](../../.agents/skills/close-out-definition/SKILL.md) 自查。
4. **同步事实**：docs 只写 now；有持久决定/约束才写 Note；既有事实变化只改 owner。
5. **交接**：逐项报已完成、未验证、未完成与下一步；仅报实跑命令。先过盲审至 `BLOCKER=0` 再归档（`pnpm backlog:close` / `pnpm notes:archive`）。

- **完成定义**：该面的最小真实检查通过；未跑的关键验收明确标缺口，细则见 [tests/README](../../tests/README.md)。
- **证据不许假绿**：命令链一律 `set -o pipefail` + `&&`——裸 `pnpm verify | tail` 取的是 `tail` 退出码，必假绿。
- **呈现即验证**：凡「启动给我看 / 呈现给我」类请求，先自己跑通、全绿才呈现（程序 = [web-window-ops skill](../../.agents/skills/web-window-ops/SKILL.md)，规则源 = [演示 runbook](./demo-scenes.md#前置本机)）；真模型面另加一轮真实会话。修不动时如实报告卡点与已排除项。
- **交付记录**：feature 或非平凡变更同 diff 更新实现、当前合同、必要验证与 Note；机械单步只改事实 owner 并跑相关检查。**“落地”= 实施到系统面；只写 RFC/搬卡不算。**
- **完成判断链（四不等式）**：**挂得上 ≠ 行为对 ≠ 装得上 ≠ 已获批**——挂载 = `preset-smoke`；行为 = 该面场景/判据；安装 = `release-smoke`；批准 = 语义审（[policy.md §P5](../policy.md)）+ 用户验收；边界 = [testing.md §1](../testing.md)。

## 3. 设计四问（写第一行代码前必答）

> 写第一行代码前先读根 [GLOSSARY.md](../../GLOSSARY.md)（领域词表）；[CODING_STANDARDS.md](../../CODING_STANDARDS.md) 仅在审查态加载（见其头注与 `AGENTS.md`）。

**前置问题**：这次改动的事实是什么？唯一入口是谁？谁读它？哪条环境轴会坏？答案落在 RFC 的 `## 事实与载体` 或 Note 的 `## 决定`/`## 后果` 正文（点名唯一入口与读/写载体）；载体登记 = [carrier-registry](../../checks/lib/carrier-registry.ts)。

| 问 | 判据 | 本 repo 落点 |
|---|---|---|
| ① 占哪个 ctx 键 / 发哪些事件 | 每个新能力一个自己的键，`inject` 声明依赖，不劫持别人的 | company-pack `src/` 的设计节 |
| ② 模型会看见什么新状态 | **日志税**：每个新的模型可见输入配 `SessionEventMap` 成员（并定 `ignorable`），否则 JSONL 回放不出来 | [architecture Note](../../notes/implemented/architecture/2026-11-10-architecture-rationale.md) §8 |
| ③ UI 与平台三区 | presenter 纯函数 → `company-slot-register.ts` → `dsh.client.inject`；红黄绿三区：绿区原生 API、黄区通用 CSS/槽、动红区须证原生替代并登记退役 | [client-ui §3](../contracts/client-ui.md#3-安全红线平台红区外挂登记与设计语言守卫) |
| ④ 证据是什么 | **红/场景先行 + 首写不变量**：机制先红测、UX 先立场景；高危四面（状态机/双投影/写闸围栏/多端隔离）首写即带穷尽表与不变量测试（[首提防漏 Note](../../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md)） | 该变更 Note 验证表或探针头注 |

## 4. 门禁分层：连通档（秒级）与行为评估分治

会话级连通冒烟只跑轻量 ping 档（范例 = [`checks/lanes/probe.entry.ts`](../../checks/lanes/probe.entry.ts)，设计要点住该脚本头注）：

| 档 | 判据 | 成本 |
|---|---|---|
| **连通档（ping）** | 每角色一句 ping（只回复「在岗」，不调工具），断言四件事：① `session/create` 成功 ② 日志出现新 `turn/end` ③ assistant 正文非空 ④ 人格进 prompt（`system/message` 含角色标记），单次直报零重试 | 全角色并发 **≈6s** |
| **行为评估** | 自然动议下多跑与过程合规判分（`Rc/Mb` + Minefield + `pass^k`），不依赖旧写死正则或共享排练场 | 见 [agent-eval-definition](../../.agents/skills/agent-eval-definition/SKILL.md) |

门禁升格与封顶判据 = [policy.md §P2](../policy.md)。

## 5. 记录与收尾

**收尾次序与六行回执形状唯一家 = [close-out-definition skill](../../.agents/skills/close-out-definition/SKILL.md)**（七步：对照授权 → 四链点名 → 语义审 → 走查与收割 → 指针与归档 → 跑门禁 → 六行回执）。本节只留指南独有的去向与推送规则：

- **对照授权原文**：语义审四输入 = [policy.md §P5](../policy.md)；机器绿灯只证机制面，结论一句话记进收尾 Note。
- **被证伪切片整片 revert**：实现 + 测试 + docs + Note 同退，另起新条目；不做半 revert 的外科修补。
- **完成离场**：验收通过后任务收口；`_backlog/` 卡（含失活 research）按其区章程关闭条件**同变更**归档，证据留 Note；未完成项写清阻塞与下一步。Note 分类与证据规则 = [notes/README.md](../../notes/README.md)。
- **流程纪律**：任务入口见 §1、Plan Mode 见 [policy §P1](../policy.md)、多步 todo 见 §2；默认遵循钉住的 DSH 纪律，升 pin 重校按 [release.md](../contracts/release.md)。
- **新门禁反证口径**：只回滚实现、保留新测试，做红 → 还原 → 绿三步留证。
- **人审反馈与清扫**：反馈成立就修并补证，不成立用技术事实反驳；条目收尾后可派独立只读子代理清扫，扫与修分家。文档卫生按指导价值取舍，不以净减行数为目标。
- **授权链与时间轴**：授权线索记在对应 Note 状态行；时间轴 = `notes/implemented/` 文件名日期 + `git log`。
- **push 落点与 pre-push 门禁**：`origin` 走 `ssh.github.com:443`，`git push origin master` 直接用；命令链须 `set -o pipefail`。
- **pre-push 强制校验**（`source tools/dev/env.sh` 接线 `.githooks`，与 [testing.md §5](../testing.md) 一致）：无条件 `verify` + 按改动面分派增量检查与去重 `vitest`（`tools/lib/core/asset-lanes.ts`）。真入口由 `pnpm smoke:surface` 与 `pnpm release --verify` 兜底；`--no-verify` 须记入 Note。
- **工作区收敛**：`tsx tools/repo/converge.ts`（`--slug` + `--charter-backfill`）；证据 = `deliverables-archive/<dir>/journal/`（[依据](../../notes/implemented/process/2026-10-30-converge-evidence-home.md)）。
- **二次复发收敛**：同模块/不变量 14 天内二次逃逸禁交第 3 补丁，须收敛架构缝或升格矩阵（`pnpm audit:escape -- --window-days 14`；[防漂移](../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)；[冷卡别名归一](../../notes/implemented/bug-fix/2026-12-30-cold-module-alias-normalization.md)）。
