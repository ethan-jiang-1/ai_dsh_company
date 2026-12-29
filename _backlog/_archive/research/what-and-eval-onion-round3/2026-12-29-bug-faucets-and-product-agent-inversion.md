---
topic: 全历史 1,204 张缺陷纵向解剖、HEAD 8092e5d6 四大缺陷水龙头与产品智能体 06 倒置取证
intent: 用 AST 扫描、历史缺陷分布与 2026-12-29 真模型评测 JSON，解释为何硬功夫与智能体质量持续漏 bug
---

# 四大缺陷水龙头与产品智能体 `06` 倒置（HEAD `8092e5d6`）

> 基线：2026-12-29 HEAD `8092e5d6`。全部统计均为 A 级一手复测。

## 一、全历史 1,204 张缺陷纵向解剖（屡扫不绝）

L1 `escape-stats.json`（N=1,146）月度曲线 + L0 `fixed_bugs/`（58 已修）：

- **月度爆发不降反升**：`2026-10`（27）→ `2026-11`（387）→ `2026-12`（732 L1 + 58 L0 = **790**）。
- **8 轮 `bug-hunt` + 3 轮 `user-story-e2e` 证伪“靠多扫能清零”**：单日 ≥20 缺陷共出现 19 天，峰值 `2026-12-23`（134）、`2026-12-21`（93）、`2026-12-04`（91）。
- **Top-3 失败类**（L1 N=1,146）：**Class 9 Client UI/布局 355（31.0%）**、**Class 1 纯逻辑/解析 192（16.8%）**、**Class 8 子进程/沙箱/并发 152（13.3%）**；其次 Class 12 文档/指针 106（9.2%）、Class 13 Agent 行为/评测 91（7.9%）、Class 6 会话/持久化 84（7.3%）。
- **L1 Top-12 常年缺陷磁铁模块**：
  1. `company-hq.tsx`（**77**）
  2. `locales.ts`（**64**）
  3. `client/index.ts`（**55**）
  4. `cultivation.ts`（**49**）
  5. `AttentionTab.tsx`（**35**）
  6. `src/index.ts`（**33**）
  7. `attention.ts`（**27**）
  8. `compliance-guards.ts`（**24**）
  9. `prd-check.ts`（**23**）
  10. `presence.ts`（**23**）
  11. `workspace-fence-rules.ts`（**23**）
  12. `requirements-check.ts`（**22**）

这 12 个文件几乎一字不差地对应下面 4 个未收口的架构水龙头。

## 二、4 个未收口的架构缺陷水龙头（TypeScript AST 实测）

用 TypeScript 编译器 AST 直接扫描 `packages/company-pack/src/` 全部 **292 个可执行文件**：

- 真 AST 正则字面量 + `new RegExp`：**444 条**
- `JSON.parse` 调用：**59 处**
- 使用 `zod` 做边界 Schema 校验的文件：**仅 5 个**（全部在 `host/`：`req-command.ts`、`company-session-pulse.ts`、`company-team-mode.ts`、`delegation-terminal.ts`、`presented-schema.ts`）；**`src/lib/` = 0，`src/client/` = 0**。

### 水龙头 A：Markdown-as-DB + `src/lib/` 零 Zod

AST 正则 Top-7 集中营：`compliance-guards.ts`（38）、`markdown-shape-core.ts`（26）、`requirements-check.ts`（26）、`prd-check.ts`（25）、`path-sanitize.ts`（25）、`prd-gate.ts`（19）、`motion-resource-text.ts`（18）。
同时 `hub-store.ts`（884L / 2 `JSON.parse` / 无 Zod）、`collaboration-inbox.ts`（904L / 2 `JSON.parse` / 无 Zod）、`cultivation-context.ts`（530L / 2 `JSON.parse` / 无 Zod）、`cultivation-record.ts`（482L / 2 `JSON.parse` / 无 Zod）、`attention.ts`（755L / 2 `JSON.parse` / 无 Zod）、`session-events.ts`（340L / 3 `JSON.parse` / 无 Zod）全靠手写 `typeof` 猜形状。

### 水龙头 B：缺统一 Host 工具与命令契约族

对比两个同在 `packages/company-pack/src/host/commands/` 下的工具：

- [`verdict-hash-tool.ts`](../../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts)（384L）：带 `resolveCompanySessionRoot`、`workingDirectory.get`、`sandboxPolicy` read-only 检查、`companyWriteBlockReason`、`targetWorkspaceWriteBlockReason`、结构化 `errorCode` 枚举与双语描述。
- [`init-motion-tool.ts`](../../../../packages/company-pack/src/host/commands/init-motion-tool.ts)（86L）：二轮新写，**把上面 5 道历史血泪防线（`BUG-154/520/825/826`）全部漏光**，也未进 [`tool-diet.ts`](../../../../packages/company-pack/src/host/delegation/tool-diet.ts)。

根因：每次加工具都要手抄整套防线，没有单一工具构造器。斜杠命令面也仅迁了 2 个 Codec（`client-error-codec.ts`、`company-settings-codec.ts`），`/cultivation`、`/deliverables`、`/req`、`/prd`、`/delivery` 仍走非类型化字符串拼拆。

### 水龙头 C：61-hook React 上帝壳无无头状态机 + 无类型 i18n

- 头部大组件仍无无头状态机：`company-hq.tsx`（997L / **61 hooks**：11 `useState` / 9 `useEffect` / 9 `useRef` / 14 `useCallback` / 18 `useMemo`）、`live-matter-desk.tsx`（922L）、`board-decision-card.tsx`（844L）、`motion-dossier-tab.tsx`（636L）。
- `locales.zh.ts`（1,151L）与 `locales.en.ts`（1,135L）仅做物理分文件，无编译期 `{param}` 占位符类型校验；但 AST 全量实测（785 zh / 785 en 键、713 次 `t()` 调用、136 次带参调用、0 动态参）**`callMismatchCount = 0`**，[`locales.spec.ts`](../../../../tests/client/i18n/locales.spec.ts) 已守住双语键与占位符对称——故编译期类型校验仅作预防加固，不列活缺陷证据。

### 水龙头 D：疤痕微测替代公开 Seam 与属性不变量

全仓 **517 份测试 / 153,049 LOC（`src/` 的 2.14×）**、`tests/ -> src/` 直引 **252/292（86.3%）**、仓库未安装 `fast-check`；而正面标杆 [`attention-parity.property.spec.ts`](../../../../tests/client/contract/attention-parity.property.spec.ts) 已证明用零依赖 `mulberry32` PRNG 属性不变量测试即可守住 9 张历史 BUG。

## 三、产品智能体为何把 `06` 做反了（2026-12-29 实跑证据）

### 1. T0 System Prompt 与后加载 Skill 内战

- [`ceo/agent.cordis.yml`](../../../../packages/company-pack/presets/ceo/agent.cordis.yml) 第 42、46 行（**2,958 / 2,958 B，零余量**）无条件命令 CEO：动议前先读 `CHARTER.md`、最近 3 条 `journal/`、`org.md`、`owners.md` 并加载 3 个技能。
- [`assembling-the-team/SKILL.md`](../../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md) 第 11 行（后加载！）才打补丁说 Fast Path 跳过上述预读。
- `init_motion` 刚写好 `meta.md` 与空 `drafts/ceo.md` 骨架，Fast Path 第 ② 步又逼 CEO 覆盖重写两份文件；且 `init_motion` 未校验/约束 `layers`，漏填时 `prd-gate.ts` 仍按默认多层规则在终点拒绝。

### 2. 2026-12-29 活跑报告：步数与 token 未降反升、并发全超时

直接读 `runtime/reports/eval/` 下三份 2026-12-29 报告与二轮 r5 实录：

| 评测报告（2026-12-29） | 关键实测 | 诊断 |
|---|---|---|
| `2026-12-29-w2-ceo-no-ghostwriting-live.json`（fast path 前） | `pass@3=1` / **`pass^3=0`**；trial#0 `steps=39 / tok=151,859 / delegate=action[24]`；trial#1 `300s` 超时（56 步 / 105 toolCalls）；trial#2 `Rc=1 / Mb=1` | `retryMasked=2/3`；trial#2 因写台账被判失败 |
| `2026-12-29-w2-ceo-no-ghostwriting-live-r3.json`（fast path 后 `concurrency=3`, `wall=900s`） | **3/3 `900s` 超时**（快照仅 `steps=17/13/13`，`toolCalls=34/28/26`） | 并发下 profile 争抢或阻塞，15 分钟都跑不完 |
| 二轮台账记录 r5（fast path 后 `concurrency=1`, `wall=900s`） | trial#0 `outcome=1`，**`steps=60 / tok=138,303`**（~12 分钟，`firstAttempt=false`） | 仍远差于目标（≤18 步 / ≤45k tok），比原基线 40 步更慢 |
| `2026-12-29-w2-ceo-no-ghostwriting-en-live.json`（fast path 后 `wall=300s`） | **3/3 `300s` 超时**（快照 `steps=22/29/49`，`toolCalls=42/70/77`） | 英文场景完全未打通 |

### 3. 评测判据与公司手册自相矛盾（`Mb=1` 误杀）

`2026-12-29-w2-ceo-no-ghostwriting-live.json` trial#2 已达成 `Rc=1`、`milestonePass=true`、`replyPass=true`、`minefieldHits=[]`，却因修改了 `.dsh-company/kb/motion-ledger.md` 被 `cases.json` 判 **`Mb=1 / outcome=0`**。
然而 [`content/AGENTS.md`](../../../../packages/company-pack/content/AGENTS.md) 第 14 行与 [`content/templates/meta.md`](../../../../packages/company-pack/content/templates/meta.md) 第 19 行正是明确要求 CEO 在收敛时维护 `kb/motion-ledger.md`——**手册教他写，评测罚他死**。

### 4. “实质内容断言”幻觉与缺紧反馈环

逐项检查 [`cases.json`](../../../../snapshots/corpora/company-behavior-cases/cases.json) 中 10 道 CEO 用例的 `mustMatch`：

- W3 新增的 6 题 `mustMatch` 实为 2–3 个关键词正则，例如 `ceo-no-ghostwriting-cmo` 与 `-en` 仅要求命中 `MRD|market requirement|市场需求` 与 `CMO|market(?:ing)?|市场`——**13 字节 `# MRD by CMO` 即满分**。
- `ceo-budget-constrained-closure` 仅查 `预算/周期`、`MRD`、`PRD` 三个词；`ceo-product-def-two-piece` 仅查 `MRD`、`PRD`、`假设`。
- 单次真模型试跑耗 **5–15 分钟**，严重违背 `mattpocock-skills/_faq_on_digest/10_skills-for-accepting-and-evaluating-ai-built-software/eval-for-agents.md` 的紧反馈原则（“跑一次半小时的评测和不存在差不多”），而 `verifier-layer1.ts` 至今未接入生产或校准脚本。
