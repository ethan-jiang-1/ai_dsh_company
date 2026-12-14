---
topic: single-agent-harness-borrowing
intent: 地基盘点：明确本仓生产态与运行态双系统上下文，解剖 704 缺陷逃逸根因（M1–M10）并盘清 vendor/dsh（dsh-v0.2.2-rc.5）运行态与开发态原生可用/未用接缝及硬空白
---

# 地基盘点：双系统上下文 × 704 缺陷逃逸取证 × `vendor/dsh` 原生能力审计

> 本材料为 [研究题名页](README.md) 的第一块地基：先看清本仓**到底已经有什么、过去为什么仍然漏掉大量 bug、`vendor/dsh` 原生已经提供了哪些没用满的组件**，再去对照外部知识包做「按需借鉴」。
>
> **二轮一手源码纠偏提示**：经 `EXP-1..7` 与逐文件重核，本文涉及「72 门禁中 `49/72` 偏文档流程（实际 A+B = `25/72`）」「`'tools/pre-execute'` 原生 fail-open（实际为自写 `catch` 放行，`ctx.tools.guard()` 主收益为单调不可撤销）」「可调用 `ctx.tools.view()`（实际 `private`）」「可子类化 `BasicCompactionEngine`（改用 `ctx.systemPrompt.context({ required: true })`）」「`'session-telemetry/record'`（仅 `feedback/*` 触发）」等 **8 项口径已更新**，请以 [材料 4：二轮源码纠偏与实验定稿](2026-12-14-experiments-and-landing-decisions.md) 为最新正本。

---

## 一、双系统上下文：生产态（Repo Harness）vs 运行态（Plugin Runtime Harness）

本仓存在两套目标不同、但通过 DSH 原语耦合的质量控制体系（[architecture.md](../../../../docs/architecture.md) · [testing.md](../../../../docs/testing.md) · [policy.md](../../../../docs/policy.md)）：

| 维度 | 系统 1：生产态（开发态 Repo Harness） | 系统 2：运行态（`packages/company-pack` 插件 Harness） |
|---|---|---|
| **被保护对象（SUT）** | 本仓源码、文档、门禁与发布物（`packages/company-pack/src` 216 个 TS/TSX 文件；`tests/` 406 个 TS/TSX 文件） | 挂载进 DSH 的桌面高管幕僚团运行时（`ceo` + 5 职能 VP + `worker*` / `quality-loop-*` 共 11 个 preset + 浏览器端 12 槽位扩展） |
| **执行边界** | 开发者 / Coding Agent 改仓提交流程：`pre-commit` → `pre-push` → CI（`.github/workflows/ci.yml`）→ `release:verify` + opt-in `drift-eval.yml` | 真人用户打开 `dsh web`（或 SDK 会话）后，模型与宿主插件在 `<workspace>/.dsh-company/` 盘上的每步读写、委派、签核、交付与前端渲染 |
| **现有主要防线** | ① 72 道结构门禁（`checks/gates/`，`pnpm verify`）；② Oxlint + TS Compiler API 五规则静态审计（`checks/lib/company-static-audit.ts` R1–R5）；③ DSH 五台阶单测/Slot/Whole-Client/Testkit 体系；④ `checks/lanes/replay.e2e.ts` 5 场景回放 + `ui-scene.entry.ts` Chromium 巡检；⑤ `checks/lanes/behavior-eval.entry.ts`（`k≥3`、`Rc/Mb`、Minefield、条件 NFR、三元组锁）+ `checks/audit/verifier-calibration-audit.ts`（Youden J）；⑥ `checks/audit/escape-rate-audit.ts` | ① `packages/company-pack/cordis.patch.yml`（禁 21+ 噪声行、开启 `fs-observation-policy`）；② `presets/<role>/agent.cordis.yml`（`compaction-basic` + `tool-result-pruner` + `tool-ask-user` `timed:120s` + `playwright-mcp --isolated` + 自包含工具行）；③ `packages/company-pack/src/host/` 守卫链（`compliance-guards.ts`、`workspace-fence.ts`、`prd-gate.ts`、`tool-diet.ts`、`team-seat-guard.ts`、`subagent-retry.ts`）；④ `packages/company-pack/src/host/logging/host-observability.ts` 原生留痕与 256KiB 轮转日志 |
| **关键约束** | **`vendor/dsh/` 绝对零字节只读**；门禁总数封顶 `MAX_GATES = 72`（[policy.md §P2](../../../../docs/policy.md)）；严禁安装重型外部 Eval 框架；`pre-push` 保持免浏览器/免 `DSH_HOME` 秒级安全网 | 必须跑在 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）之上，禁止在插件层自造账号权限层、Redis 写作锁或允许分身运行时自改 skill（详见 `notes/rejected/`） |

---

## 二、Git 与 704 缺陷逃逸法医取证：为什么门禁这么多还是漏了？

依据 `checks/audit/escape-rate-audit.ts` 实跑结果（2026-12-14）、`_backlog/_archive/ledger.json` 水位与 `_backlog/_archive/fixed_bugs/` 107 张 L0 热池缺陷卡统计（`BUG-007..715`）：

### 2.1 全仓逃逸量化全貌（截至 2026-12-14 `acac1d86`）

- **总规模**：累计分配 715 个 BUG ID——**704 张真已修缺陷**（L1 冷账 597 张 `BUG-007..608` + L0 热池 107 张 `BUG-609..715`）、10 张撤回/非缺陷、1 张挂起（`BUG-212`）。
- **逃逸率未随防线波次下降（反而因深度审计暴露存量盲区而走高）**：
  - **90 天全期**（`2026-09-15` 起，2,251 commits）：704 缺陷 → **31.27 bugs / 100 commits**；具名守卫覆盖 **599/704（85.09%）**。
  - **30 天近窗**（`2026-11-14` 起，969 commits）：553 缺陷 → **57.07 bugs / 100 commits**；具名守卫覆盖 **544/553（98.37%）**。
  - **7 天防线全落后窗口**（`2026-12-07` 起，232 commits，即防御 1–3 波与 Eval 1–4 波全部落地之后）：140 缺陷 → **60.34 bugs / 100 commits**，具名守卫 **140/140（100%）**；L0 热池 107 张卡中含 **9 张 P0、68 张 P1、30 张 P2**。
  - **最后一批对抗深审（`BUG-669..715`，47 张卡，12-13..14）**：**100% 为 P0/P1（4 张 P0 + 43 张 P1，0 张 P2）**！其中单是 `BUG-681..715` 35 张卡即对应 `02750982` 集中开卡，并在随后通过 `b42f133e`、`2d8660cb`、`f39ecdfd`、`48eed69e`、`24cb162b`、`2704e0a0`、`90b580ee`、`b0e003dc`、`6ed9fa81`、`08ddc75c`、`208b4e7f`、`4fdfa63e` 与 `1088bcfa` 等多轮提交与盲审补口才彻底收清。
- **失败类重心迁移**（90 天全量 vs 最近 7 天）：
  - 全期 Top 5：#9 Client UI/浏览器/布局 `263（37.4%）`、#8 子进程/沙箱/并发 `93（13.2%）`、#1 纯逻辑/数据变换 `87（12.4%）`、#13 Agent 行为决策与守卫 `85（12.1%）`、#6 会话/持久化/迁移 `64（9.1%）`。
  - 7 天热池（140 缺陷）：#9 Client UI `75（53.6%）`（曾受升级至当前 `dsh-v0.2.2-rc.5` 系列与 UI 大改冲击）、#13 行为决策 `17（12.1%）`、#1 纯逻辑 `13（9.3%）`、#6 持久化/迁移 `12（8.6%）`、#8 子进程/沙箱 `8（5.7%）`；而在末批 `BUG-669..715` 中重心明显切回 **Host 安全守卫、工作区锚点与读写一致性**。
- **高频复发热点模块（`escape-rate-audit` 90d Top）**：
  - `packages/company-pack/src/client/locales.ts`（61 次）、`packages/company-pack/src/client/index.ts`（51 次）、`packages/company-pack/src/client/ux/company-hq.tsx`（51 次）、历史 `client/ui/styles.ts`（45 次，已拆分迁至 CSS Modules 与 `packages/company-pack/src/client/ui/global.css`）、`packages/company-pack/src/host/cultivation/cultivation.ts`（39 次，其中 24 次在 7 天内爆发！）、历史 `shipped-shape.mjs`（38 次，已迁至 `tools/release/shipped-shape.ts`）、`packages/company-pack/src/index.ts`（28 次）、`checks/lanes/ui-scene.entry.ts`（21 次，全部在近 7 天——**检测车道自身破了 21 次**）、`packages/company-pack/src/host/delegation/compliance-guards.ts`（近 7 天 8 次）、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`（近 7 天 7 次）。

### 2.2 十大真实逃逸机理（`M1–M10`）与三面归因

为什么 **72 道门禁 + 98.4% 具名守卫覆盖率 + 406 个测试文件** 下依然会连续漏出 P0/P1？根因不在「测试数量不够」，而在以下 10 条结构性缝隙：

| 机理 | 真实逃逸案例（实证） | 生产态原因 | 运行态原因 | 未利用的 DSH 原生缝 |
|---|---|---|---|---|
| **M1 · ParseGap 与开放 Schema 参数遮蔽** | `BUG-688`（P0：`write` 传 `{ path: 'notes.md', file_path: '.../final.md' }` 绕过合规守卫）；`BUG-675→681→4fdfa63e`（`org.md` 48h 三连漏：括号空缺、标题激活、全角/零宽/中文职称别名绕过）；`BUG-682/705`（`verdict-hash` 吞闭合符及首/末重复 token 分叉） | 单测仅测孤立正则或单一参数名；`tests/checks/src-lib-mutation.test.ts` 只对 3 个 `src/lib/` 文件跑 7 组手写探针，未覆及解析边界矩阵 | 手写微解析器散落多处；未对工具调用参数做「单次严格解析 + 字段白名单剥离」 | 早期未以真实 `@deepseek-ai/dsh-tool-testkit` + 真实 `dsh-tool-fs` 驱动守卫往返（直到 `1088bcfa` 与 `authority-write-pipeline.spec.ts` 才补上） |
| **M2 · 盘内信任边界缺失（模型自注入）** | `BUG-695`（P0：模型写 `AGENTS.md` 持久注入后续会话）、`BUG-696`（P0：模型写 `overrides/AGENTS.md` 跨全角色注入）、`BUG-697`（写 `startup.json` `wiki` 扩读白名单）、`BUG-698`（伪造 `deliverables-index.json`）、`BUG-672/678` | 围栏单测仅验证「工作区内 vs 工作区外」，未构建同盘内「宿主权威面 vs 模型可写面」对抗夹具 | 把 `.dsh-company/` 与盘根视作均质可写区，未物理切分宿主权威只读文件集 | 围栏跑在可被上层/异常 fail-open 放行的 'tools/pre-execute'，未下沉为单调 `ctx.tools.guard()` |
| **M3 · 宿主/会话盘根锚点碎片化** | `BUG-694`（P0：盘外开会话回退 `headerCwd`，模型可读写 `~`/本仓源码）、`BUG-676/680`（`cd` 后 `header.cwd` 过期复发）、`BUG-683/685/686/687/706`（次盘/子目录自造 `.dsh-company` 劫持）、`BUG-708`（迁方法漏软链校验） | 多个 host 模块各自实现路径解析且未做「跨消费者统一根解析」合同测试 | 7 个消费点分别用 `header.cwd` / `bootWorkspace` / `workingDirectory` 凑兜底 | 未全面收口到唯一根解析原语与真实 `WorkingDirectory` 服务集成验证 |
| **M4 · 读写模型/双源与衍生索引分叉** | `BUG-710`（写改首行 `status:` 而读认末行，导致 reject 后仍 `open` 且可双采纳）、`BUG-709`（`SLUG_RE` 放行而 DSH skill loader 静默拒载）、`BUG-711`（归档隐藏有效方法）、`BUG-703/704/707`、`BUG-684/690`（lineage 误把分叉根当子代理，三度复发） | 仅测自家 `parse*`/`check*` 自洽性，未做「写入产物 → 真实下游 Loader 消费」差分 | 写侧、读侧、归档侧与下游 `FileSystemSkillProvider` 各用一套正则/文法 | 未在测试期直连真实 `FileSystemSkillProvider` 验可加载性（后在 `tests/host/contract/cultivation-skill-loader.spec.ts` 补齐） |
| **M5 · 过度宽泛的 Fail-Open 与豁免退化** | `BUG-699`（盘外找不到 `org.md` 竟默认放行 5 席 VP）、`BUG-702`（`drafts/` 空目录跳过全部校验）、`BUG-701`（未知稿名直接放行）、`BUG-712`（`--role` 被吞）、`BUG-533`（静默吞 promise 错）、`BUG-631`（P0：脚本抛 `__name` 错导致对比度审计检查 0 个元素却判 PASS） | 既有单测本身甚至锁死了错误跳过行为（`prd-gate` 空目录跳过）；审计脚本缺 `checked > 0` 反向防真空绿守卫 | 守卫/解析在「缺失/不可读/异常」时倾向放行保可用，给模型留出「刻意删空/移走文件即可绕过闸门」的后门 | — |
| **M6 · Prompt / Skill / 工具面承诺与运行态脱节** | `BUG-713`（`language-policy.ts` 在 prompt 里教模型写中文 `meta.md` 字段，而闸门只认英文键 → 模型照 prompt 写就能绕过门禁）、`BUG-700`（守卫写死 `subagent` 而 CEO 实际挂载 `subagent_research`）、`BUG-671`（旧 UI 指南与缺失角色挂载） | `tests/presets/tool-surface-consistency.spec.ts` 靠静态手维护工具表且只扫反引号；Doc-as-Test 未覆盖运行态动态拼出的 `systemPrompt` | 守卫硬编码工具字面名而非从运行时挂载工具表自省；Prompt 改动与解析器改动脱钩 | 守卫未读 `ctx.tools.view()` / 真实 composed preset 工具面；未使用基于挂载清单的动态分类门禁 |
| **M7 · Client 巨石文件、红区 CSS 与生命周期竞态** | `company-hq.tsx` / `styles.ts` 大爆炸提交（11-28/12-04 两波即炸出上百 bug）；`BUG-613/614/620/632`（红区 `display: none` 破坏键盘导航、CSS 叠层冲突）；`BUG-679`（未订阅快照 + 嵌套 `slots.inject` 泄漏）；`BUG-691/692/693`（选区培养归属/超长/气泡范围出错） | 局部重构常缺垂直小切片限制；旧测试大量采用只验静态 HTML 的渲染快照 | 组件未严格遵循 DSH 无状态/作用域生命周期，跨实例/重挂载与 `keepMounted` 清除逻辑易漏 | 未充分使用 `dsh-client-test-runtime` 的 `TestClient.reload/unload`（真实 HMR 循环）与 `dsh-remote-mock` 断流故障注入 |
| **M8 · DSH 上游 Seam 变更与契约盲猜** | `BUG-610`（P0：`ui-brand-official` 同优先级撞车与官方 logo 泄漏）、`BUG-616`（P0：误把子代理 `activation` 当交付完成）、`BUG-668`（`subagentchat` 只覆写 `title` 未给 `body` 致空白）、`BUG-669`（`ConversationInteractionRegistry` 先注册先赢被官方 `message-quotes` 抢走）；早先 `BUG-432/473/533/540` | 升 pin 前缺乏针对官方 bundle 全部默认插件（含 `official` 构建档、交互注册表、Tab 扩展）的组合差分雷达 | 把 `vendor/dsh` 当被动黑盒库，未针对其隐藏优先序/排他规则建立回归护栏 | `WEB_PROFILE_BUNDLES` 组合测试未覆及扩展槽位完整性与 `official` 构建档；大量自造类型替身遮蔽上游真实类型变化 |
| **M9 · 浅层替身测试、779 处类型逃逸与「守门员自己坏了」** | 禁用 `vi.mock`/`as any` 后测试代码转向 `as never`/`as unknown as` 填自造数据结构；`checks/lanes/ui-scene.entry.ts` 本身 7 天连出 21 个 BUG（`BUG-630..650/673`）；`1088bcfa` 提交不得不同步把 11 处「只到纯函数判据」的测试补到真入口 | `checks/lib/static-audit-baselines.json` 至 12-14 仍冻结着 **779 处测试类型逃逸**（`593 as never` + `186 as unknown as`）、**158 处源码类型逃逸**（`82 as unknown as` + `76 Record<string, unknown>`）、**31 个 `hostDirectFs` 文件**、**11 处冻结 `.header.cwd` 读点**、**34 处裸 `slots.register`**；同时 72 道门禁中 **49/72（68.1%）** 用于守仓库文档与流程簿记，挤压了真行为/变异预算 | — | 未将 `dsh-tool-testkit`、`dsh-loader-smoke`、`dsh-llm-mock-server` 随机种子故障作为防线标配 |
| **M10 · 出口脱敏与多语言策略分散（打地鼠）** | 12-09 至 12-14 连续爆发 **15 起**同类泄漏（`BUG-647..654/656..661/663/664/714/715`）：`errno`、主机绝对路径、临时文件名、英文会话夹杂中文拒答提示 | 仅针对单个报错点补字符串断言，未做全工具回执统一出口扫描 | 没有在工具/命令/deny 回执出口设立单一 `redact + localize` 包装缝 | — |

---

## 三、`vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）原生能力摸底

在不修改 `vendor/dsh/` 一字节的前提下，逐包核查真实源码后把其机制划分为三类：**已在跑（看清其边界）、原生已供但本仓未接线（零造轮子先用满）、原生确实没有（真缺口）**。

### 3.1 运行态：已默认挂载且在跑的原生组件及边界

依据 `vendor/dsh/packages/bundle/base/cordis.patch.yml`、`vendor/dsh/packages/bundle/web-app/cordis.patch.yml` 与本仓 `packages/company-pack/cordis.patch.yml`：

| 原生包 / 源码锚点 | 挂载状态与参数 | 它原生帮你做了什么 | 它的真实能力极限（不能指望它做的事） |
|---|---|---|---|
| `repeat-tool-reminder`（`vendor/dsh/packages/guard/repeat-tool-reminder/src/index.ts`） | Host 默认开启：`thresholds: [3, 5, 8]`、`argumentsPreviewChars: 500` | 统计同一会话内**严格连续**同工具且 `deepKeySortedJson(args)` 完全相同的调用，在 'tools/post-execute' 注入渐强提醒；用户新消息清零 | **① 只劝阻不阻断**（永远放行 `next()`）；**② 参数变一字节或 `A→B→A→B` 交替即清零**，防不住「变参重试风暴」与无进展死循环 |
| `timeout-policy`（`vendor/dsh/packages/guard/timeout-policy/src/index.ts`） | Host 默认开启 | 在 'tools/execute' 给声明了 `timeoutMs` 的工具套可控截止计时器，超时转 `ToolTimeoutError` (`TOOL_TIMEOUT`) | **仅覆盖显式带 `timeoutMs` 的工具**（未写即无限期等）；**零 per-step / per-turn / per-session 墙钟超时** |
| `spill-policy` + `spill-local`（`vendor/dsh/packages/spill/spill-policy/src/index.ts`、`vendor/dsh/packages/spill/spill-local/src/index.ts`） | Host 默认开启：`maxInlineTokens: 12500`、`cleanupPeriodDays: 30` | 在 'tools/post-execute' 对除 `read` 外的超大输出做头尾保留（50/50）并全文落 `0600` 临时文件，向模型返回路径与 `offset/limit` 提示 | 存储异常或缺计量器时**静默 fail-open** 把大输出留在上下文；不做按行/结构体语义裁切 |
| `compaction-basic` + `tool-result-pruner`（`vendor/dsh/packages/compaction/compaction-basic/src/index.ts`、`vendor/dsh/packages/compaction/compaction-tool-result-pruner/src/index.ts`） | `web-app` 禁用全局行、改由各 preset 自挂；本仓 11 个 preset 均已内嵌（`thresholdChars: 8192` / `4096` / `1024`） | `agent/pre-step` 与溢出重试时自动压缩历史，保持工具调用配对平衡，并通过把原对话前缀与 `COMPACTION_INSTRUCTION` 拼在同一用户末尾复用厂商 KV 缓存 | `COMPACTION_INSTRUCTION` 与 `CHECKPOINT_PREAMBLE` 是模块私有通用编码助手模板（无法通过 YAML 配置注入公司治理锚点）；`tool-result-pruner` 仅在压缩周期运行、不对正文文本保留摘要锚点 |
| `compaction-image-offload`（`vendor/dsh/packages/compaction/compaction-image-offload/src/index.ts`） | Host 默认开启 | 遇到 `IMAGE_OFFLOAD_REQUIRED_CODE` 溢出错误时自动卸载最老图片并重试而不扣 LLM 重试额度 | 纯被动响应溢出，无主动数量/像素上限预算 |
| `llm-retry` + `token-meter`（`vendor/dsh/packages/llm/llm-retry/src/index.ts`、`vendor/dsh/packages/llm/token-meter/src/index.ts`） | Host 默认开启 | `llm-retry` 按 provider adapter 策略做指数退避重试（默认 `maxRetries: 5`）；`token-meter` 拆四桶记 token 并维护 `contextPressure` 投影 | `llm-retry` **仅单 provider 重试**（无跨模型降级、无跨步会话级重试总闸）；`token-meter` **仅记 token，无美元费用换算、无跨子代理账单聚合、无预算阻断** |
| `session-checkpoint-policy`（`vendor/dsh/packages/session/session-checkpoint-policy/src/index.ts`） | Host 默认开启 | 在 `llm/stream`、顶层 'tools/execute'、`agent/pre-step` 前 fail-closed 刷盘 | **仅刷 JSONL 会话日志**，不是 workspace 文件/git 回滚检查点 |
| `mcp-manager` + `mcp-client`（`vendor/dsh/packages/mcp/mcp-manager/src/index.ts`、`vendor/dsh/packages/mcp/mcp-client/src/tools.ts`） | Web 默认挂载；公司各角色以 `browser-use-playwright-mcp`（`--isolated`）消费 | 处理 stdio/HTTP 传输、`toolCallTimeoutMs`（默认 `60000`）、脱敏错误透传；收到 `isError: true` 时抛异常转成 `ToolRuntime` 报错 | **① 完全忽略 MCP `annotations`（`readOnlyHint` 等），全部 MCP 工具被迫串行**；② 遇 DSH JSON Schema 子集不支持的关键字时**静默退化为 `{}`**；③ Native 模式下 `output.render()` **只读 `result.content`**，若工具仅返回 `structuredContent` 会渲染为空白占位；④ 调用前不做本地 `inputSchema` 校验 |
| `fs-observation-policy` | `base` 默认关闭，**本仓 `cordis.patch.yml` 已显式启用** | 在单进程内提供文件读后写新鲜度核对与 `FS_STALE_VERSION` 拒写 | 只保单进程新鲜度，不管多进程独占锁 |
| `session-telemetry-otel` + `otel`（`vendor/dsh/packages/session/session-telemetry-otel/src/index.ts`、`vendor/dsh/packages/telemetry/otel/src/index.ts`） | Host 默认开启（`mode: FEEDBACK_ONLY`） | 仅在收到 `feedback/*` 事件时截断上传脱敏前后缀日志至 OTLP Logs | **① 仅 OTLP Logs，零 Trace/Span（无 `traceparent` 父子链）、零 Metrics**；② 默认内建模式仅支持 `FEEDBACK_ONLY | DISABLED`；③ **`session-telemetry/record` 自身不含任何 PII/密钥脱敏规则** |

### 3.2 运行态：原生已暴露但 `packages/company-pack` 当前「零消费」的 6 个高杠杆接缝

实测 `grep` 确认：`packages/company-pack/src` 对以下 5 项中的前 5 条目前均为 **0 处使用**（第 5 条仅部分自省）：

1. **`agent/pre-step` waterfall + `agent.cancel()` + `ctx.tokenMeter`（`vendor/dsh/packages/core/agent/src/index.ts`、`vendor/dsh/packages/core/agent-loop/src/agent.ts`）**
   - `agent/pre-step` 每次模型请求前同步收到 `{ agent, messages, turn, step, signal, modelSelection }`，返回 `{ kind: 'reject' }` 即可**零模型费用直接熔断当前 turn**（写入 `turn/end: { kind: 'blocked' }`），返回 `{ kind: 'enter', messages }` 可在 `step N-1` 注入收口告警；搭配 `agent/status` 监听 + `agent.cancel({ kind: 'hook', reason })` 可实现完整 turn/session 级硬墙钟熔断。本仓目前完全没有消费此钩子。
2. **`ctx.on('tools/post-execute')` waterfall（`vendor/dsh/packages/core/tools/src/pipeline.ts`）**
   - 原生支持 `{ kind: 'accept', content? | value?, additionalContexts? }` 与 `{ kind: 'block', feedback, info?, additionalContexts? }`（**即便 tool 已经跑完，也可将结果翻为 `isError: true` 并丢弃其 `deferContext()`**，且在工具抛错后同样触发）。这是实现「**尝试 vs 已生效副作用分离（attempt-vs-effect）**」、**非相同参数重试风暴检测**、**Verification-First 载荷完整性校验**、**工具回执统一脱敏/语言收口**的天然单源卡口，本仓目前 0 处监听。
3. **`agent/turn-stopping` serial + `agent.steer()`（`vendor/dsh/packages/core/agent-loop/src/agent.ts`）**
   - 在模型准备结束回合（无工具调用且 `inbox.nextStep` 为空）时同步阻塞等待；插件可在此运行零 LLM 完备性核验并调用 `agent.steer()` 打回补救（受有限步数计数器封顶）。本仓目前 0 处监听。
4. **`BasicCompactionEngine.protected summarize()` 子类钩子（`vendor/dsh/packages/compaction/compaction-basic/src/index.ts`）**
   - 官方文档注明确指出 `summarize()` 是专门保留的唯一子类扩展缝。本包可在不改 `vendor/dsh` 的前提下，在 company profile 中禁用默认 `compaction-basic` 并挂载继承它的公司摘要引擎，把「当前动议 slug、已消耗签核、未决风险、不可越权代笔清单」强制钉入摘要锚点（`summarizer.ts`）。
5. **`ctx.tools.view()` 工具表自省 + 单调 `ctx.tools.guard()`（`vendor/dsh/packages/core/tools/src/pipeline.ts`）**
   - 本仓 `compliance-guards.ts` 与 `team-seat-guard.ts` 已用了单调不可覆盖的 `ctx.tools.guard()`，但 `workspace-fence.ts` 与 `prd-gate.ts` 仍停留在**外层异常即 fail-open 放行**的 'tools/pre-execute'；且各守卫仍手工枚举工具名（导致 `BUG-678/689/700`），没有在挂载期读 `ctx.tools.view()` 对所有工具做「写/委派/交付/只读」全覆盖闭集检查。
6. **`session-telemetry/record` 脱敏流 + `tool-executor-ptc`（`vendor/dsh/packages/session/session-telemetry/src/index.ts`、`vendor/dsh/packages/core/tool-executor-ptc/src/index.ts`）**
   - `session-telemetry/record` 提供可同步 fail-closed 脱敏所有入遥测事件与运维错误的挂点；`ptc-runtime-node` 已随 `base` 默认挂载，`tool-executor-ptc` 支持为特定高噪音只读研究 preset 开启沙箱内批量工具脚本执行（所有内部调用依然强制经过 `ToolExecutionPipeline` 与 `tools.guard()`）。

### 3.3 运行态：`vendor/dsh` 确认不存在的原生能力（真缺口）

- **无内建 `maxSteps` / `maxTurns` / USD 预算熔断器**：`AgentLoop.Config` 仅含 `maxParallelToolCalls`（默认 `10`）与 `agents[]`，`agent.ts` 的 `step` 循环为 `while (true)`。
- **`runtime-diagnostics/invariants` 已于 `v0.2.0-rc.2` 彻底移除**（见 `vendor/dsh/docs/upgrade-guide/v0.2.0-rc.2/remove-runtime-invariants/guide.md`），宿主运行态不再提供内置不变量断言服务。
- **`compaction-basic` 不支持通过 YAML 配置自定义提示词或锚点**；也无法锁定历史中间节点免于被摘要覆盖。
- **'tools/pre-execute' 刻意禁止改写输入参数**（因入参已在日志冻结），故参数冗余键污染（`BUG-688`）必须靠守卫拒写或工具层剥离。
- **`experimental/hook-protocol` 与 `experimental/auto-review` 均为实验性且不适合直接承接公司核心门禁**：`hook-protocol`（`vendor/dsh/packages/experimental/hook-protocol/src/index.ts`）定位为外部 shell bridge 且基础设施异常 fail-open；`auto-review`（`vendor/dsh/packages/experimental/auto-review/src/index.ts`）仅在禁用写沙箱的 `auto` 权限档触发、策略硬编码且同模型自评，与公司「无 Shell + 确定性红线」正交。

### 3.4 开发态（生产态）：`vendor/dsh` 已暴露测试支持包与内部验证蓝本盘点

| 载体 | 原生已有能力（经源码核验） | `ai_dsh_company` 现状与未挖潜处 |
|---|---|---|
| `@deepseek-ai/dsh-tool-testkit` | `executeToolFixture`（直驱真实 `ToolExecutionPipeline`：'tools/pre-execute' → `ctx.tools.guard()` → 'tools/execute' → 'tools/post-execute' → `result`）与 `executeModelToolFixture`（经真实 Native/PTC 执行器编码参数并校验 `output.schema`） | 仅在 `tests/host/contract/tool-pipeline-testkit.spec.ts` 与 `tests/host/contract/authority-write-pipeline.spec.ts` 测了 `pre-execute`/`guard`；**尚未用于 'tools/post-execute'、原生 vs PTC 差分、以及全部安全/培养/围栏边界回归** |
| `@deepseek-ai/dsh-llm-mock-server` | 24 种 HTTP/SSE 故障行为（含 `empty`、`stream_eof`、`partial_eof`、`partial_disconnect`、`malformed_json`、`malformed_event`、`wrong_content_type`、`rate_limit` 429、`service_unavailable` 503、`context_overflow` 与可重现 PRNG 种子 `random` 混沌模糊） | 已用于基础重试测试，**尚未开启 `random` 种子故障注入矩阵与 `200 OK` 畸形/残缺载荷 (`partial_eof` / `wrong_content_type`) 对模型壳容错验证** |
| `@deepseek-ai/dsh-session-snapshot` | **`identity.ts` 已原生内建保等价 ID 脱敏 `redactSessionSnapshotIds`**（统一编排 `{{session:1}}`、`{{message:1}}` 等，同 ID 同号、异 ID 异号）；另提供 `workspace.ts`（`captureWorkspaceSnapshot`）与 `manifest.ts`（`parseSnapshotManifest`） | `checks/lanes/replay.e2e.ts` 已用 `identity.ts` 与 `normalize.ts`，但**未将其与 `dsh-tool-testkit` 组装为离线 `$0` Cut-Point 决策切面重放器**（上游自身也只有 fork 子代理的 `inheritedEventCount` 切片，无通用切点重放器） |
| `@deepseek-ai/dsh-llm-replay` | 纯按位置游标匹配的流式重放与 `{{fromRequest:<regex>}}` 提取、`paceMs` 速率模拟、`assertConsumed()` 未消耗完检出 | 仅在 `replay.e2e.ts` 整场进程重放使用；需要注意：Cordis 插件 `apply()` 会丢弃 `ReplayHandle`，**子进程重放默认不跑 `assertConsumed()`**，且它**不校验请求 prompt/tool 漂移**（靠后置 sidecar 差分兜底） |
| `@deepseek-ai/dsh-client-test-runtime` & `@deepseek-ai/dsh-remote-mock` | 除 `SlotTestRuntime` 与 `createClientTest` 外，还原生暴露 **`TestClient.reload(pkgName)` / `unload(pkgName)`**（真实 Loader HMR 循环）、`options.access`（Peer 权限拒绝测试）、`allowInactiveEntries: false`（默认严格全激活）、`mock.streams.fail/push/drained/opened`（**零 sleep 流断连与背压驱动**）、`mock.remote` Vitest spy 代理 | 本仓仅用到基础 `SlotTestRuntime` 与 `createClientTest`、`openStream`，**尚未引入 `TestClient.reload/unload`、`streams.fail/drained` 断流竞态、以及 `official` vs `dev` 双构建档组合验证** |
| `@deepseek-ai/dsh-loader-smoke` | `resolveExampleLaunch`（`src` vs 编译后 `lib/` **纯 Node** 双态启动，剥离 `tsx` 掩盖的 ESM/导出缺陷）、`runLoaderSmoke`、`runFixtureTurn` | 本仓仅引用了 `resolveExampleMode`，**尚未用 `resolveExampleLaunch` 跑打包后纯 Node Loader 冒烟** |
| `@deepseek-ai/dsh-agent-loop-testkit` | 挂载真实 `AgentRegistry`/`ToolRuntime`/`SessionStore`/`AgentLoop` 并暴露 `harness.claim()`；但注：**可编程 `MockAdapter` 与压缩单测驱动在上游属内部测试文件，未进导出包** | 本仓已充分复用其挂载能力；若需「强制压缩断点自动注入」驱动，需在本仓 `tests/support/` 补薄层脚本化 `LlmAdapter`（不改 `vendor/dsh`） |
| 上游 `vendor/dsh/scripts/` 仓库纪律蓝本（不可直接 import，可低成本镜像到本仓 `checks/`） | ① `vendor/dsh/scripts/verify-cordis-config.ts`（含 `validatePresetPlaneSeparation()` 防 preset 重复挂载 host 活跃行及静默 shadow + 静态字段禁 JS 表达式）；② `vendor/dsh/scripts/lint-rule-fingerprint.spec.ts`（SHA-256 钉死 `.oxlintrc.json` 规则集防静默放宽）；③ `vendor/dsh/scripts/verify-type-equiv.ts`（TS AST 校验文档与源码导出类型 1:1 等价）；④ `vendor/dsh/scripts/slot-walk.ts`（自动扫描 client `SlotMap` 声明与注册）；⑤ `vendor/dsh/scripts/verify-no-bare-dispatcher.ts`（防裸 `undici` 绕过代理）；⑥ `vendor/dsh/scripts/pre-merge-check.ts`（`off/report/block` 分级门）与 `vendor/dsh/scripts/change-scope.ts`（硬化的 git 变更域采集） | 对应本仓 `M6/M8/M9` 真实空白——尤其是 **`validatePresetPlaneSeparation()`**、**Oxlint 配置指纹锁** 与 **Client 槽位 AST 自动巡检** 均属 <100 行高杠杆蓝本 |
