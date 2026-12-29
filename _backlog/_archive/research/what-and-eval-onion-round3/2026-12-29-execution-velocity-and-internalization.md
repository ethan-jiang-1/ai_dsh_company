---
topic: 三轮提速架构（V1–V6）与关键经验永久内化矩阵（I1–I6）
intent: 正面回答用户「思考清楚如何动手速度快」与「重要经验内化、今后获益」，把方法落进反馈环、契约族、门禁与合同而非散文
---

# 执行提速架构（V1–V6）与永久内化矩阵（I1–I6）

> 依据：二轮实测 16.8 小时 / 133 次提交（仅 ~15% 真正修产品/加功能）、`pnpm verify` 单跑 **~21s**、单次 CEO 全链路真模型评测 **5–15 分钟**。目标：**把有效工程产出率从 15% 拉到 ≥65%，并在架构与门禁里永久消除已踩过的坑**。

## 一、如何动手速度快（V1–V6）

### V1 · 消灭提交级仪式税（立省 ~65% 机械提交）

- **现状**：二轮 59/133（44.4%）是台账行与研究更新提交，10/133（7.5%）是 Note 修补；每拆 1 个单消费者文件就单开 1 篇 Note + 1 条台账 commit + 1 次全量校验。
- **改法**：
  - 严守 Note 三问门槛：纯重构、测试拆并、覆盖率补齐 **0 Note**；整波只在确立可复用规则/边界时写 **1 篇**决定 Note。
  - 禁止每个微切片单独刷研究台账 commit；波末一次汇总验收结果与 commit 区间。
  - 把“每切片必过 `pnpm verify` + `test`”改为下文 V3 的三档节奏。

### V2 · 先跑通 worktree 原型再一次提审（把 6 轮盲审压成 ≤2 轮）

- **现状**：二轮 G5 仅设计合同就跑了 **6 轮 Spec + 4 轮 Standards 盲审（53 分钟 / 11 commits）**，核心原因是纸面写设计时漏了 reader/writer 一侧与 `claims===0` 边界，靠盲审挤牙膏。
- **改法**：凡涉及跨模块 Schema/门禁/重构，先在 `runtime/tmp/` 临时 worktree 里跑通端到端最小原型（读 + 写 + 负控 + 真命令输出），一次性写齐 `## What 契约` 五字段与门禁完成面后再派并行双轴盲审。

### V3 · 三档反馈环纪律（<3s 内环 vs ~15s 切片环 vs 波末全量）

仓库 [`checks/run-gates.ts`](../../../../checks/run-gates.ts) 第 34 行早已提供单门重跑参数 `--only <id> --fail-fast`，二轮却几乎全程裸跑全量：

| 档位 | 触发时机 | 命令组合 | 目标耗时 |
|---|---|---|---|
| **L0 内环** | 每次改完代码 | `pnpm exec vitest run <目标文件>` + `pnpm verify --only <受影响门> --fail-fast` + `pnpm lint:staged` | **< 3–5 秒** |
| **L1 切片环** | 垂直切片收口（1 个 commit） | 受影响 `tsconfig` + `pnpm test <受影响目录>` + 受影响门禁 | **~15 秒** |
| **L2 波末门** | 整波合入/交接前 | 1 次全量 `verify && typecheck && lint && dup && test && smoke:surface` + **域级覆盖率地板** | 一次收口 |

配合 **I2（取消 414 键逐文件地板）**，彻底消灭二轮那种“拆完代码→9 次提交填 V8 覆盖率红项”的返工循环。

### V4 · 高杠杆垂直减法，消灭切肉式假工作

- **禁止**再做 `srcIn=1` 浅文件抽离或凑行数拆测试。
- 改用 1 道高杠杆深 Seam（例如 `defineCompanyHostTool` 统一工具工厂、headless `CompanyHqController` + 零依赖 `mulberry32` 属性不变量 + `bug-graduation`）**一次切穿生产实现、真实消费者与公开 Seam 测试**，当场退役旧浅层代码与旧微测。
- 每次合入前用 `rg` 验活调用方 `> 0`，杜绝 `verifier-layer1.ts` 和 `validate_deliverable` 这类半接线幽灵返工。

### V5 · 10–20s Tier-A 原子 LLM 评测内环（产品智能体迭代提速 20×）

- **现状**：每次调提示词/工具都冷启完整 CEO+CMO 多进程全链路（5–15 分钟/试，`concurrency=3` 还直接 900s 超时）。
- **改法**：先抓 1 次完整逐工具调用 trace 锁死瓶颈步骤；随后建 **Tier-A 原子能力评测**（单角色单回合 / 单工具决策 / 10–20s/试）高频迭代；**只在 Tier-A 稳定全绿后**，跑 1 次 Tier-B 全链路 `behavior-eval.entry.ts`（`concurrency=1` 防 profile 竞争）。

### V6 · Frontier 并行 + 独立 worktree

借 `mattpocock-skills/_for_coding_agents/04-slicing-and-context/vertical-slicing-frontier.md` 与 `subagent-orchestration.md`：对无写入重叠的垂直切片（如 `host/commands`、`client/locales`、`tools/lib/eval`）以及调研/原型/双轴盲审并行派发；父子间只传稀疏指针（Spec / 切片契约 / commit），不复制对话流水账。

## 二、重要经验永久内化矩阵（I1–I6）

原则：**能进编译器/测试/门禁的绝不留散文；能进审查标准的绝不塞常驻 `AGENTS.md`；绝不把长期教训仅埋进归档研究页。**

| # | 要永久消灭的复发失败 | 内化落点（单一 owner） | 强制层级 |
|---|---|---|---|
| **I1** | 新宿主工具漏防线（`init_motion` 绕过 read-only/写闸/工作区根/`tool-diet`）或注册后零调用（`validate_deliverable` / `verifier-layer1`） | `defineCompanyHostTool`（必填 `tier`，编译期强绑 `tool-diet` + 内置 5 道防线）；扩展 [`host-composition.spec.ts`](../../../../tests/host/index/host-composition.spec.ts) 断言全部注册工具显式入 `tool-diet` 且具活消费方 | 编译期 + 契约族测试 |
| **I2** | 逐文件覆盖率棘轮倒逼把私有 helper 导出成新模块（`error-text.ts`）或复制 `*-waveN` 拆测 | `checks/lib/coverage-baseline.ts` 升级为域/公开 Seam 地板 + 安全红线文件地板；[`CODING_STANDARDS.md`](../../../../CODING_STANDARDS.md) §4 补反例条款 | 棘轮重塑 + 审查准则 |
| **I3** | 以行数/文件数当代理 KPI 诱导 997L 压线与 `srcIn=1` 浅拆 | `_backlog/issues/README.md` 与 [`docs/policy.md`](../../../../docs/policy.md) §P1 `/goal` 段明文禁裸行数/文件数代理 KPI；[`CODING_STANDARDS.md`](../../../../CODING_STANDARDS.md) §1 加“单消费者浅抽离必过 Deletion Test” | 模板/政策 + 审查准则 |
| **I4** | 每切片 1 Note 制造施工日记通胀，且 `notes-format` 漏拦 `77 绿` / `5239 / 467 files` | 收紧 [`docs/guides/dev-loop.md`](../../../../docs/guides/dev-loop.md) 与 `.agents/skills/agent-note-definition/SKILL.md`（纯重构/拆并/补覆盖禁建 Note）；增强 [`notes-format.ts`](../../../../checks/gates/notes-format.ts) 检出变体计数收据（须收窄边界避开 `74.5KB → 40.8KB` / `0.109s` 误报，见 EXP-2b） | 门禁 + 操作规范 |
| **I5** | 全程盲跑全量慢环、无原型硬提审、LLM 改动直接上 15 分钟全链路 | [`docs/guides/dev-loop.md`](../../../../docs/guides/dev-loop.md) §2 固化 V3 三档反馈环与 V2 先原型后审；沉淀常驻 Tier-A 原子 LLM 评测脚手架 | 操作手册 + 常驻评测基建 |
| **I6** | T0 persona 0B 余量死锁、T0↔Skill 内战、评测与手册对 `motion-ledger.md` 互相打架 | [`docs/contracts/presets.md`](../../../../docs/contracts/presets.md) 固化“文书/校验/收口簿记归宿主 Layer 1，T0/Skill 只留判断与边界、零内战”；[`handbook-budget.ts`](../../../../checks/gates/handbook-budget.ts) 改合理天花板；统一 `cases.json` 与手册台账契约 | 产品合同 + 门禁 + 评测源 |

## 预期净收益与反退化检验

本轮内化本身**不增加常驻 `AGENTS.md` 体积，不新增第 59 门**（全部复用现有 `notes-format.ts`、`host-composition.spec.ts`、`handbook-budget.ts`、`coverage-baseline.ts` 与 `CODING_STANDARDS.md`）。生效标志 = 下一轮实施中：真正产品/架构提交占比从 **15% → ≥65%**、盲审轮数 **≤2 轮**、`bug-graduation.json` 实际非空、且活跃 Note 数与测试总 LOC **净下降**。
