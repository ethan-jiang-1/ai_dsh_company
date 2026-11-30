# Agent Note: 缺陷修复的证据门：修 = 改动面 + 红→绿 + 可对账提交

Status: implemented

> （2026-11-14 落地）

## 问题

上游 = 用户 2026-11-14：「红→绿证据非常重要，一定要内化到流程里头——发生过这种事：让你批修一批 bug，你直接把状态改了之后移动了卡，但 repo 什么都没变……修必须有流程，而且必须有红绿证据，否则就是扯淡」，并要求把约定写进根 `AGENTS.md` 或 `_backlog/AGENTS.md`。
同一类病的上一次 = [落地语义](2026-11-13-landing-semantics.md)（“落地 = 可验证变更 + 实跑证据”，当时只覆盖问题轨的 `## 落地证据`）。

## 决定

**缺陷轨沿用「落地语义」的同一判据，并把它做成机械门**：归档的 `status: 已修` 卡（`opened` ≥ 2026-11-14）
必须有非空 `## 修复证据`，四行缺一即 `pnpm verify` 红（门禁 = `checks/gates/fix-evidence.mjs`）：

1. `- 改动面：` 至少一个仓库相对反引号路径；不越界且不落在 `_backlog/`、`notes/`、`vendor/`——证据必须指向
   系统面（代码/门禁/测试/文档/内容），只改卡与 Note 不算修复；路径真伪由第 3 步与证据提交 changed files 求交集验证（纯删除型修复在 HEAD 已不在盘上同样可对账，BUG-171）。
2. `- 红：` / `- 绿：` 非空，且各自点名一条真实测试/验证运行命令（反引号里的 `pnpm …`/`node …`/`npx …`/`vitest …`/`sh …`，显式排除 `git …` 等版本控制命令防伪证，BUG-182），
   **红绿必须出现同一条命令**——红→绿的定义就是同一条命令复跑。
3. `- 提交：commit <sha>`：sha 存在、**是 HEAD 的祖先**（当前分支能复算）、提交日期 ≥ `opened`、
   且该提交的 changed files 与改动面相交（文件相等或在目录下）——“卡上说的改动面”必须真在那次提交里出现过。

**入口四处一句 + 一处细则**（一处事实一个家）：根 `AGENTS.md` 的“落地”句加缺陷轨同判据与指针；
`_backlog/AGENTS.md` 的「落地与走流程」和 `修复已落地` 行加出口物；**另加两份按目录自动注入的门牌**
（`_backlog/bugs/AGENTS.md`、`_backlog/_archive/fixed_bugs/AGENTS.md`）——归档动作发生的那一刻，
平台会把「迁移动作不是修复 + 四行字段 + 先提交后搬卡」直接注入模型上下文，不靠它记得去读章程。
细则住章程「缺陷的通道」；`bugs/README` 的收口要求与模板给字段形状。写路径 = 先落代码提交（拿到 sha）→
再归档补 `## 修复证据`。

**为什么是「提交对账」而不是只查卡面文字**：卡面可以写得像真的；把“改动面 vs 证据提交”做成交集判定，
才把“写清楚了”升级成“对得上账”。这同时挡住事故原形：只有状态翻转与 `git mv` 的提交里，没有任何
改动面路径可被对到。

## 备选方案

- **只写散文/只在门牌加一句**：本轮之前根 AGENTS.md 已有“落地 = 可验证变更 + 实跑证据”，事故照样发生；
  用户明确要求机械化，散文只能当入口提示。
- **复用 `guard-red-record`**：它只查「spec 标题声称守卫某事故 → 必须有负例留证行」，不查归档卡、不查
  提交、也不区分事故卡是否真的被修；把它扩成两件事会让判据与报错都失焦。
- **检查“归档提交是否改了非 `_backlog/` 文件”**：会误伤合法的文档/索引收口提交（修复常是多提交，
  归档提交只搬卡）；也和 [落地语义](2026-11-13-landing-semantics.md) 已否决的“提交黑名单”同病。
- **让门禁真执行红/绿命令**：等于在 `verify` 里跑全量测试，成本不可接受；执行归 `pnpm test` 与 pre-push，
  本门只判“是否存在且可对账”。
- **要求 PR / CI artifact**：本仓没有 PR 门禁；证据必须落在仓内、可离线复算。
- **用 `留痕：commit <sha>` 替代 `- 提交：`**：`留痕` 是“决定留痕”的裁决（Note/commit/none），语义不同；
  且多数卡用 Note。证据提交必须独立成字段，才能与改动面对账。

## 状态事实与载体

| 项 | 内容 |
|---|---|
| 事实 | 缺陷“修了”= 系统面改动 + 红→绿 + 可对账提交；翻状态/搬卡不是修复 |
| 唯一入口（判据） | `checks/gates/fix-evidence.mjs`（四行形状 + 提交交集；前向生效 `opened` ≥ 2026-11-14） |
| 规则原文 | [_backlog 章程](../../../_backlog/README.md)「缺陷的通道」的「修复证据」小节 |
| 入口提示 | 根 `AGENTS.md` 的“落地”句、`_backlog/AGENTS.md`「落地与走流程」与五道门表 |
| 卡模板 | [_backlog/bugs/README.md](../../../_backlog/bugs/README.md) 的 `## 修复证据` 段 |

## 验证

| 层 | 失败类 | 负控（见过红） |
|---|---|---|
| 结构门禁 `pnpm verify`（`fix-evidence ×24` 张新已修卡） | 12 | 真树植入四种形状各红一次、各自还原后绿（原话见门禁头注）：① 删 BUG-160 的 `## 修复证据` → `缺「## 修复证据」…`；② `- 提交：commit deadbeef` → `提交 deadbeef 不存在`；③ 改动面改成该提交没改过的 `packages/company-pack/src/host/commands/prd-gate.ts` → `提交 85e6fec9 没有改到改动面里的任何路径`；④ 改动面改成 `notes/implemented/…` → `只指向卡/笔记/vendor（不算系统面改动）`；⑤ 红/绿换成两条不同命令 → `红/绿没有同一条命令`；⑥ `- 提交：` 改成不在 HEAD 历史的 `7fe04557` → `不在 HEAD 历史上` |
| 自测 `tests/checks/fix-evidence.test.mjs`（21 passed） | 12 | 临时 git 仓库钉住四行形状、命令一致性与提交交集（合法卡绿；缺节/坏 sha/路径不存在/只指 notes/提交没改到/命令不一致/无命令/非 HEAD 祖先 各自红） |
| 全量 | — | `pnpm test` 247 files / 2057 tests；`pnpm typecheck` / `lint` / `dup` / `test:checks` 全绿；`pnpm verify` ALL PASS |

## 未覆盖轴

- [policy] **证据强度只到“对账 + 形状”**：门禁只验提交交集与命令可解析，不在 `verify` 内重跑测试 → `checks/gates/fix-evidence.mjs`、`.githooks/pre-push`
- [environment-gap] **浅克隆不可达提交**：`--is-shallow-repository` 为 true 且 sha 不可达时显式计入跳过数，完整历史归本地与 CI → `checks/gates/fix-evidence.mjs`、`tests/checks/gate-mutation.test.mjs`
- [policy] **存量祖父豁免**：`opened < 2026-11-14` 的历史已修卡不追补，新卡从严 → `checks/gates/fix-evidence.mjs`
- [policy] **多提交修复只对账主提交**：卡面 `- 提交：` 锚定主证据 SHA，不逐笔枚举辅助提交 → `checks/gates/fix-evidence.mjs`
- [policy] **文档型缺陷修复允许指向 `docs/`**：只拦截纯 `_backlog/` / `notes/` / `vendor/` 伪修复 → `checks/gates/fix-evidence.mjs`
